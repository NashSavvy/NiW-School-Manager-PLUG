import { useEffect, useState } from 'react';
import CentralLayout from '../components/central/CentralLayout';
import { centralApi } from '../services/centralApi';
import type { ApplicationListResponse, ApplicationStats, SchoolApplicationSummary } from '../domain/central';

const emptyStats: ApplicationStats = { total: 0, SUBMITTED: 0, UNDER_REVIEW: 0, CLARIFICATION_REQUESTED: 0, APPROVED: 0, REJECTED: 0 };

function formatDate(value: string) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('en-GH', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function ControlCentre() {
  const [stats, setStats] = useState<ApplicationStats>(emptyStats);
  const [recent, setRecent] = useState<SchoolApplicationSummary[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    centralApi<ApplicationListResponse>('/api/central/applications/list?page=1&pageSize=5')
      .then((data) => { if (active) { setStats(data.stats || emptyStats); setRecent(data.items || []); } })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Unable to load central overview.'); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, []);

  return (
    <CentralLayout title="Overview" subtitle="A central view of school applications and platform onboarding.">
      {error && <div className="form-notice form-notice--error">{error}</div>}
      <div className="central-stat-grid">
        <article className="central-stat-card"><span className="central-stat-label">ALL APPLICATIONS</span><strong>{busy ? '—' : stats.total}</strong><small>Applications visible to your role</small></article>
        <article className="central-stat-card"><span className="central-stat-label">AWAITING REVIEW</span><strong>{busy ? '—' : stats.SUBMITTED}</strong><small>Newly submitted</small></article>
        <article className="central-stat-card"><span className="central-stat-label">UNDER REVIEW</span><strong>{busy ? '—' : stats.UNDER_REVIEW}</strong><small>Being assessed by NiW</small></article>
        <article className="central-stat-card"><span className="central-stat-label">CLARIFICATION</span><strong>{busy ? '—' : stats.CLARIFICATION_REQUESTED}</strong><small>Further explanation recorded</small></article>
      </div>
      <section className="central-panel">
        <div className="central-panel-heading"><div><h2>Recent school applications</h2><p>Private to authorised NiW central administrators.</p></div><a className="button button--outline button--small" href="/control-centre/applications">View all applications →</a></div>
        {busy ? <div className="central-empty">Loading recent applications…</div> : recent.length === 0 ? <div className="central-empty">There are no applications available in your review scope.</div> : (
          <div className="central-table-wrap"><table className="central-table"><thead><tr><th>School</th><th>Location</th><th>Submitted</th><th>Status</th><th /></tr></thead><tbody>
            {recent.map((application) => <tr key={application.applicationId}><td><strong>{application.school.schoolFullName}</strong><small>{application.applicationReference}</small></td><td>{application.school.district}, {application.school.region}</td><td>{formatDate(application.submittedAt)}</td><td><span className={`application-status status-${application.status.toLowerCase()}`}>{application.status.replaceAll('_', ' ')}</span></td><td><a className="central-row-link" href={`/control-centre/applications/${encodeURIComponent(application.applicationId)}`}>Review →</a></td></tr>)}
          </tbody></table></div>
        )}
      </section>
      <div className="central-info-strip"><span className="central-info-icon">i</span><p><strong>Confidential platform administration.</strong> School administrators and teachers cannot view this Control Centre, the application queue or other schools registered on the platform.</p></div>
    </CentralLayout>
  );
}
