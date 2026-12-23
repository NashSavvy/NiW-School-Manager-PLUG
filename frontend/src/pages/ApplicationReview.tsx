import { useCallback, useEffect, useState } from 'react';
import CentralLayout from '../components/central/CentralLayout';
import SchoolMapPreview from '../components/location/SchoolMapPreview';
import { useCentralAuth } from '../context/CentralAuthContext';
import { centralApi } from '../services/centralApi';
import type { SchoolApplicationDetail, WorkspaceProvisioningJobStatus } from '../domain/central';

interface ApplicationReviewProps { applicationId: string }

function formatDateTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('en-GH', { dateStyle: 'medium', timeStyle: 'short' });
}

const RELATIONSHIPS: Record<string, string> = {
  PROPRIETOR_OWNER: 'Proprietor / Owner',
  HEADTEACHER_HEAD_OF_SCHOOL: 'Headteacher / Head of School',
  SCHOOL_ADMINISTRATOR: 'School Administrator',
  AUTHORIZED_REPRESENTATIVE: 'Authorised Representative',
};
const OWNERSHIPS: Record<string, string> = {
  PRIVATE: 'Private',
  PUBLIC_GOVERNMENT: 'Public / Government',
  MISSION_FAITH_BASED: 'Mission / Faith-based',
  COMMUNITY: 'Community',
};
const LEVELS: Record<string, string> = {
  CRECHE: 'Creche', NURSERY: 'Nursery', KINDERGARTEN: 'Kindergarten', PRIMARY: 'Primary', JUNIOR_HIGH: 'Junior High School',
};

export default function ApplicationReview({ applicationId }: ApplicationReviewProps) {
  const { user } = useCentralAuth();
  const [application, setApplication] = useState<SchoolApplicationDetail | null>(null);
  const [busy, setBusy] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [clarification, setClarification] = useState('');
  const [decisionReason, setDecisionReason] = useState('');
  const [confirmDecision, setConfirmDecision] = useState<'APPROVE' | 'REJECT' | ''>('');
  const [provisioningBusy, setProvisioningBusy] = useState(false);
  const [workspaceNotice, setWorkspaceNotice] = useState('');
  const [workspaceJob, setWorkspaceJob] = useState<WorkspaceProvisioningJobStatus | null>(null);
  const [invitationBusy, setInvitationBusy] = useState(false);
  const [invitationNotice, setInvitationNotice] = useState('');
  const [invitationSent, setInvitationSent] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const result = await centralApi<SchoolApplicationDetail>(`/api/central/applications/detail?applicationId=${encodeURIComponent(applicationId)}`);
      setApplication(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load the school application.');
    } finally {
      setBusy(false);
    }
  }, [applicationId]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (application?.status !== 'APPROVED') {
      setWorkspaceJob(null);
      return;
    }
    let active = true;
    centralApi<WorkspaceProvisioningJobStatus>('/api/central/workspaces/status?applicationId=' + encodeURIComponent(applicationId))
      .then((status) => {
        if (active && status.jobStatus !== 'NOT_STARTED') setWorkspaceJob(status);
      })
      .catch(() => {
        // The application detail remains usable if the status lookup is temporarily unavailable.
      });
    return () => { active = false; };
  }, [application?.applicationId, application?.status, applicationId]);

  const provisioningIsActive = Boolean(workspaceJob && ['QUEUED', 'IN_PROGRESS', 'RETRY_PENDING'].includes(workspaceJob.jobStatus));

  useEffect(() => {
    if (!provisioningIsActive || !workspaceJob?.jobId) return;
    let active = true;
    let timer: number | undefined;
    const poll = async () => {
      try {
        const status = await centralApi<WorkspaceProvisioningJobStatus>('/api/central/workspaces/status?jobId=' + encodeURIComponent(workspaceJob.jobId));
        if (!active) return;
        setWorkspaceJob(status);
        if (status.jobStatus === 'SUCCEEDED' || status.jobStatus === 'FAILED') {
          void load();
          return;
        }
      } catch {
        // Keep the last known job state and retry after a short delay.
      }
      if (active) timer = window.setTimeout(() => { void poll(); }, 5000);
    };
    timer = window.setTimeout(() => { void poll(); }, 5000);
    return () => { active = false; if (timer !== undefined) window.clearTimeout(timer); };
  }, [provisioningIsActive, workspaceJob?.jobId, load]);

  const recordClarification = async () => {
    if (clarification.trim().length < 5) { setError('Enter a clear clarification question.'); return; }
    setActionBusy(true); setError(''); setNotice('');
    try {
      await centralApi('/api/central/applications/clarification', {
        method: 'POST',
        body: JSON.stringify({ applicationId, message: clarification.trim() }),
      });
      setClarification('');
      setNotice('Clarification request saved in the application history. Applicant notification and response channels will be connected in a later integration step.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save the clarification request.');
    } finally { setActionBusy(false); }
  };

  const startReview = async () => {
    setActionBusy(true); setError(''); setNotice('');
    try {
      await centralApi('/api/central/applications/start-review', { method: 'POST', body: JSON.stringify({ applicationId }) });
      setNotice('Application marked as under review.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to start the review.');
    } finally { setActionBusy(false); }
  };

  const submitDecision = async () => {
    if (!confirmDecision) return;
    if (confirmDecision === 'REJECT' && decisionReason.trim().length < 5) {
      setError('A clear reason is required when rejecting an application.');
      return;
    }
    setActionBusy(true); setError(''); setNotice('');
    try {
      const result = await centralApi<{ status: string; provisioningStatus?: string }>('/api/central/applications/decision', {
        method: 'POST',
        body: JSON.stringify({ applicationId, decision: confirmDecision, reason: decisionReason.trim() }),
      });
      setConfirmDecision('');
      setDecisionReason('');
      setNotice(result.status === 'APPROVED'
        ? 'Application approved. Its workspace provisioning status is now pending; the provisioning module will handle folder, workbook and administrator creation.'
        : 'Application rejected. The reason has been recorded in the central review history.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The decision could not be saved.');
    } finally { setActionBusy(false); }
  };

  const provisionWorkspace = async () => {
    setProvisioningBusy(true);
    setError('');
    setNotice('');
    setWorkspaceNotice('');
    try {
      const result = await centralApi<WorkspaceProvisioningJobStatus & { alreadyProvisioned?: boolean }>('/api/central/workspaces/provision', {
        method: 'POST',
        body: JSON.stringify({ applicationId }),
      });
      setWorkspaceJob(result);
      setWorkspaceNotice(result.alreadyProvisioned || result.jobStatus === 'SUCCEEDED'
        ? 'This school workspace is already provisioned.'
        : 'Provisioning job accepted. Job reference: ' + result.jobId + '. Setup will continue in the background.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Workspace provisioning did not complete. A safe retry is available.');
      await load();
    } finally {
      setProvisioningBusy(false);
    }
  };

  const sendAdminInvitation = async () => {
    setInvitationBusy(true); setError(''); setInvitationNotice('');
    try {
      const result = await centralApi<{ recipient: string; status: string; expiresAt: string }>('/api/central/workspaces/provision', {
        method: 'POST',
        body: JSON.stringify({ applicationId, action: 'INVITE_ADMIN' }),
      });
      setInvitationSent(true);
      setInvitationNotice('Invitation sent to ' + result.recipient + '. The secure link expires in 72 hours. Resending will invalidate the previous link.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The administrator invitation could not be sent.');
    } finally { setInvitationBusy(false); }
  };

  const revokeAdminInvitation = async () => {
    setInvitationBusy(true); setError(''); setInvitationNotice('');
    try {
      await centralApi('/api/central/workspaces/provision', {
        method: 'POST', body: JSON.stringify({ applicationId, action: 'REVOKE_ADMIN_INVITE' }),
      });
      setInvitationSent(false);
      setInvitationNotice('The outstanding school administrator invitation has been revoked.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The invitation could not be revoked.');
    } finally { setInvitationBusy(false); }
  };

  const isSuperAdmin = user?.role === 'NIW_SUPER_ADMIN';
  const finalDecision = application?.status === 'APPROVED' || application?.status === 'REJECTED';
  const coordinates = application?.school.location;
  const mapUrl = coordinates && Number.isFinite(coordinates.latitude) && Number.isFinite(coordinates.longitude)
    ? `https://www.openstreetmap.org/?mlat=${coordinates.latitude}&mlon=${coordinates.longitude}#map=17/${coordinates.latitude}/${coordinates.longitude}`
    : '';

  return (
    <CentralLayout active="applications" title="Application review" subtitle="Inspect the school profile and record a NiW registration decision.">
      <div className="application-review-toolbar"><a href="/control-centre/applications" className="central-back-link">← Back to application queue</a>{application && <span className={`application-status status-${application.status.toLowerCase()}`}>{application.status.replaceAll('_', ' ')}</span>}</div>
      {error && <div className="form-notice form-notice--error">{error}</div>}
      {notice && <div className="form-notice form-notice--success">{notice}</div>}
      {busy ? <div className="central-panel central-empty">Loading application details…</div> : !application ? (
        <div className="central-panel central-empty central-empty--large"><strong>Application unavailable</strong><small>The application could not be found or is outside your assigned review scope.</small></div>
      ) : (
        <>
          <section className="application-summary-banner">
            <div><span className="central-eyebrow">APPLICATION REFERENCE</span><h2>{application.school.schoolFullName}</h2><p>{application.applicationReference} · Submitted {formatDateTime(application.submittedAt)}</p></div>
            <div className="application-summary-meta"><span>{OWNERSHIPS[application.school.ownershipType] || application.school.ownershipType}</span><strong>{(application.school.educationLevels || []).map((level) => LEVELS[level] || level).join(' · ')}</strong></div>
          </section>

          <div className="application-detail-grid">
            <section className="central-panel application-detail-panel">
              <div className="central-panel-heading"><div><h2>School identity and contacts</h2><p>Information supplied in the application.</p></div></div>
              <div className="detail-field-grid">
                <div><small>Official name</small><strong>{application.school.schoolFullName}</strong></div>
                <div><small>Short name</small><strong>{application.school.schoolShortName || '—'}</strong></div>
                <div><small>Ownership</small><strong>{OWNERSHIPS[application.school.ownershipType] || application.school.ownershipType}</strong></div>
                <div><small>Year established</small><strong>{application.school.yearEstablished || '—'}</strong></div>
                <div><small>School email</small><strong>{application.school.schoolEmail}</strong></div>
                <div><small>School telephone</small><strong>{application.school.schoolPhone}</strong></div>
                <div className="detail-field-wide"><small>Website</small><strong>{application.school.website || '—'}</strong></div>
              </div>
              <div className="detail-subheading">School leadership</div>
              <div className="detail-field-grid">
                <div><small>Headteacher / Head of School</small><strong>{application.schoolLeadership.headOfSchoolFullName}</strong></div>
                <div><small>Position</small><strong>{application.schoolLeadership.headOfSchoolPosition}</strong></div>
                <div><small>Telephone</small><strong>{application.schoolLeadership.headOfSchoolPhone || '—'}</strong></div>
              </div>
            </section>

            <section className="central-panel application-detail-panel">
              <div className="central-panel-heading"><div><h2>School location</h2><p>GhanaPostGPS and map-pin details.</p></div></div>
              <div className="gps-address-card"><small>GHANAPOSTGPS DIGITAL ADDRESS</small><strong>{application.school.location.ghanaPostGpsAddress}</strong></div>
              <div className="detail-field-grid">
                <div><small>Region</small><strong>{application.school.region}</strong></div>
                <div><small>District</small><strong>{application.school.district}</strong></div>
                <div><small>Community</small><strong>{application.school.community}</strong></div>
                <div><small>Capture method</small><strong>{application.school.location.locationCaptureMethod === 'GHANAPOSTGPS_RESOLVED' ? 'GPS address resolution' : 'Manual map pin'}</strong></div>
                <div className="detail-field-wide"><small>Physical directions / landmark</small><strong>{application.school.physicalAddress}</strong></div>
                <div><small>Latitude</small><strong>{application.school.location.latitude}</strong></div>
                <div><small>Longitude</small><strong>{application.school.location.longitude}</strong></div>
              </div>
              {mapUrl && <a href={mapUrl} target="_blank" rel="noreferrer" className="button button--outline button--small location-open-link">Open school location on map ↗</a>}
              <SchoolMapPreview latitude={application.school.location.latitude} longitude={application.school.location.longitude} schoolName={application.school.schoolFullName} />
            </section>

            <section className="central-panel application-detail-panel">
              <div className="central-panel-heading"><div><h2>Applicant information</h2><p>Person who submitted the school application.</p></div></div>
              <div className="detail-field-grid">
                <div><small>Applicant name</small><strong>{application.applicant.fullName}</strong></div>
                <div><small>Position</small><strong>{application.applicant.position}</strong></div>
                <div><small>Email</small><strong>{application.applicant.email}</strong></div>
                <div><small>Telephone</small><strong>{application.applicant.phone}</strong></div>
                <div className="detail-field-wide"><small>Relationship to school</small><strong>{RELATIONSHIPS[application.applicant.relationshipToSchool] || application.applicant.relationshipToSchool}</strong></div>
              </div>
            </section>

            <section className="central-panel application-detail-panel">
              <div className="central-panel-heading"><div><h2>Academic profile</h2><p>Optional capacity and school structure estimates.</p></div></div>
              <div className="detail-field-grid">
                <div><small>Estimated learners</small><strong>{application.academicProfile.learnerPopulationEstimate ?? '—'}</strong></div>
                <div><small>Estimated teachers</small><strong>{application.academicProfile.teacherPopulationEstimate ?? '—'}</strong></div>
                <div className="detail-field-wide"><small>Classes offered</small><strong>{application.academicProfile.classLevels?.join(', ') || '—'}</strong></div>
                <div className="detail-field-wide"><small>Academic calendar notes</small><strong>{application.academicProfile.academicCalendarNotes || '—'}</strong></div>
              </div>
            </section>
          </div>

          <section className="central-panel clarification-history-panel">
            <div className="central-panel-heading"><div><h2>Review and clarification history</h2><p>Actions recorded by NiW central administrators.</p></div></div>
            {application.clarificationHistory.length === 0 ? <div className="central-empty central-empty--compact">No clarification messages have been recorded.</div> : <div className="clarification-list">{application.clarificationHistory.map((item, index) => <article key={`${item.createdAt}-${index}`}><div><strong>{item.type === 'NIW_CLARIFICATION_REQUEST' ? 'Clarification requested' : item.type}</strong><small>{item.actorEmail || 'NiW administrator'} · {formatDateTime(item.createdAt)}</small></div><p>{item.message}</p></article>)}</div>}
            {application.decisionReason && <div className="decision-history-note"><small>Final decision note</small><p>{application.decisionReason}</p></div>}
          </section>

          {!finalDecision && (
            <section className="central-panel application-action-panel">
              <div className="central-panel-heading"><div><h2>Review actions</h2><p>Record the next action for this school application.</p></div></div>
              {['SUBMITTED', 'CLARIFICATION_REQUESTED'].includes(application.status) && <div className="review-action-row"><div><strong>Begin assessment</strong><small>Move the application into the active review queue.</small></div><button type="button" className="button button--outline button--small" onClick={() => void startReview()} disabled={actionBusy}>Mark under review</button></div>}
              <div className="review-clarification-form"><label htmlFor="clarificationMessage">Request clarification</label><textarea id="clarificationMessage" rows={3} value={clarification} onChange={(event) => setClarification(event.target.value)} placeholder="Ask a clear question about information already supplied. Do not request documents." /><div><small>Saved to the application history. Applicant messaging is a later integration item.</small><button type="button" className="button button--outline button--small" onClick={() => void recordClarification()} disabled={actionBusy || clarification.trim().length < 5}>Record clarification</button></div></div>
              {isSuperAdmin && <div className="review-decision-area">
                {!confirmDecision ? <div className="review-decision-buttons"><button type="button" className="button button--primary" onClick={() => setConfirmDecision('APPROVE')} disabled={actionBusy}>Approve school</button><button type="button" className="button button--danger" onClick={() => setConfirmDecision('REJECT')} disabled={actionBusy}>Reject application</button></div> : (
                  <div className="decision-confirm-panel"><strong>{confirmDecision === 'APPROVE' ? 'Confirm school approval?' : 'Confirm application rejection?'}</strong><p>{confirmDecision === 'APPROVE' ? 'The application will be approved and marked as awaiting workspace provisioning. No Drive folder, workbook or administrator account is created in this stage.' : 'The applicant’s submission will be rejected. Provide a clear reason for the record.'}</p><textarea value={decisionReason} onChange={(event) => setDecisionReason(event.target.value)} rows={2} placeholder={confirmDecision === 'REJECT' ? 'Required rejection reason' : 'Optional approval note'} /><div><button type="button" className="button button--outline button--small" onClick={() => setConfirmDecision('')} disabled={actionBusy}>Cancel</button><button type="button" className={confirmDecision === 'APPROVE' ? 'button button--primary button--small' : 'button button--danger button--small'} onClick={() => void submitDecision()} disabled={actionBusy || (confirmDecision === 'REJECT' && decisionReason.trim().length < 5)}>{actionBusy ? 'Saving…' : confirmDecision === 'APPROVE' ? 'Confirm approval' : 'Confirm rejection'}</button></div></div>
                )}
              </div>}
              {!isSuperAdmin && <div className="central-info-strip"><span className="central-info-icon">i</span><p>Operations administrators can record review notes and request clarification for applications assigned to them. Final approval and rejection are reserved for the NiW Super Administrator.</p></div>}
            </section>
          )}
          {finalDecision && <div className="final-decision-banner"><strong>{application.status === 'APPROVED' ? 'Application approved' : 'Application rejected'}</strong><span>{application.status === 'APPROVED' ? `Provisioning status: ${application.provisioningStatus || 'PENDING'}.` : 'This application has reached a final decision.'}</span></div>}
          {application.status === 'APPROVED' && (
            <>
            <section className="central-panel application-action-panel">
              <div className="central-panel-heading">
                <div><h2>School workspace</h2><p>Create or safely retry this school's private Drive folder and 47-tab workbook.</p></div>
                <span className={`application-status status-${String(application.provisioningStatus || 'PENDING').toLowerCase()}`}>{application.provisioningStatus || 'PENDING'}</span>
              </div>
              {workspaceNotice && <div className="form-notice form-notice--success">{workspaceNotice}</div>}
              {workspaceJob && workspaceJob.jobStatus !== 'NOT_STARTED' && (
                <div className="central-info-strip">
                  <span className="central-info-icon">i</span>
                  <p>
                    <strong>Provisioning job: {workspaceJob.jobStatus.replaceAll('_', ' ')}</strong>
                    {workspaceJob.currentStage && <> · Current stage: {workspaceJob.currentStage.replaceAll('_', ' ').toLowerCase()}</>}
                    {` · ${workspaceJob.completedStages?.length || 0} of 18 stages completed.`}
                    {workspaceJob.lastErrorCode && <> Error code: {workspaceJob.lastErrorCode}.</>}
                    {workspaceJob.jobId && <> Job ID: {workspaceJob.jobId}.</>}
                  </p>
                </div>
              )}
              {isSuperAdmin && <div className="review-action-row">
                <div><strong>{application.provisioningStatus === 'SUCCEEDED' ? 'Workspace already created' : 'Provision school workspace'}</strong><small>School ID and School Code are reserved server-side. A retry will reuse the same identity and previously created resources.</small></div>
                <button type="button" className="button button--primary button--small" onClick={() => void provisionWorkspace()} disabled={provisioningBusy || provisioningIsActive || application.provisioningStatus === 'SUCCEEDED'}>{provisioningBusy ? 'Submitting…' : provisioningIsActive ? 'Provisioning in background…' : application.provisioningStatus === 'SUCCEEDED' ? 'Provisioned' : (application.provisioningStatus === 'FAILED' || workspaceJob?.jobStatus === 'FAILED') ? 'Retry provisioning' : 'Provision workspace'}</button>
              </div>}
              {!isSuperAdmin && <div className="central-info-strip"><span className="central-info-icon">i</span><p>Workspace provisioning is restricted to the NiW Super Administrator.</p></div>}
            </section>
            {isSuperAdmin && application.provisioningStatus === 'SUCCEEDED' && (
              <section className="central-panel application-action-panel">
                <div className="central-panel-heading"><div><h2>School administrator activation</h2><p>Send a secure activation invitation to the primary administrator prepared in this school's workbook.</p></div></div>
                {invitationNotice && <div className="form-notice form-notice--success">{invitationNotice}</div>}
                <div className="review-action-row">
                  <div><strong>Invite primary school administrator</strong><small>The invitation goes directly to the registered administrator email. A new invitation invalidates any previous activation link.</small></div>
                  <div className="review-decision-buttons">
                    <button type="button" className="button button--primary button--small" onClick={() => void sendAdminInvitation()} disabled={invitationBusy}>{invitationBusy ? 'Processing…' : 'Send / resend invitation'}</button>
                    {invitationSent && <button type="button" className="button button--outline button--small" onClick={() => void revokeAdminInvitation()} disabled={invitationBusy}>Revoke invitation</button>}
                  </div>
                </div>
              </section>
            )}
            </>
          )}
        </>
      )}
    </CentralLayout>
  );
}
