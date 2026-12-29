import { useEffect, useState } from 'react';
import Brand from '../components/Brand';

type StaffSession = {
  email: string;
  schoolId: string;
  schoolCode: string;
  schoolName: string;
  staffId: string;
  userId: string;
};

type AttendanceAssignment = {
  assignmentId: string;
  classId: string;
  className: string;
  academicYearId: string;
  academicYearName: string;
  termId: string;
  termName: string;
  startDate: string;
  endDate: string;
};

type AttendanceContext = {
  staffId: string;
  staffName: string;
  schoolId: string;
  schoolCode: string;
  schoolName: string;
  asOfDate: string;
  accessStatus: string;
  effectiveClassAssignments: AttendanceAssignment[];
  upcomingClassAssignments: AttendanceAssignment[];
};

function readCsrfCookie() {
  const entry = document.cookie.split('; ').find(value => value.startsWith('niw_staff_csrf='));
  return entry ? decodeURIComponent(entry.slice('niw_staff_csrf='.length)) : '';
}

function formatDate(value: string) {
  if (!value) return 'Not specified';
  const date = new Date(value + 'T00:00:00Z');
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('en-GH', {
        day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC'
      }).format(date);
}

function parseAttendanceContext(value: unknown, user: StaffSession): AttendanceContext {
  if (!value || typeof value !== 'object') {
    throw new Error('The attendance service returned an invalid response. Refresh the page or contact your school administrator.');
  }

  const data = value as Partial<AttendanceContext>;
  if (
    typeof data.staffId !== 'string' ||
    typeof data.schoolId !== 'string' ||
    data.staffId !== user.staffId ||
    data.schoolId !== user.schoolId ||
    !Array.isArray(data.effectiveClassAssignments) ||
    !Array.isArray(data.upcomingClassAssignments)
  ) {
    throw new Error('Your staff identity or class responsibilities could not be verified. Please contact your school administrator.');
  }

  return {
    staffId: data.staffId,
    staffName: typeof data.staffName === 'string' ? data.staffName : '',
    schoolId: data.schoolId,
    schoolCode: typeof data.schoolCode === 'string' ? data.schoolCode : user.schoolCode,
    schoolName: typeof data.schoolName === 'string' ? data.schoolName : user.schoolName,
    asOfDate: typeof data.asOfDate === 'string' ? data.asOfDate : '',
    accessStatus: typeof data.accessStatus === 'string' ? data.accessStatus : 'UNKNOWN',
    effectiveClassAssignments: data.effectiveClassAssignments,
    upcomingClassAssignments: data.upcomingClassAssignments
  };
}

export default function SchoolStaffWorkspaceHome() {
  const [user, setUser] = useState<StaffSession | null>(null);
  const [scope, setScope] = useState<AttendanceContext | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [attendanceOpening, setAttendanceOpening] = useState(false);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const response = await fetch('/api/school-staff/session', {
          credentials: 'same-origin',
          cache: 'no-store'
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || payload.ok !== true || !payload.user) {
          throw new Error(payload.message || 'Your staff session is not active.');
        }

        const sessionUser = payload.user as StaffSession;
        if (
          typeof sessionUser.staffId !== 'string' ||
          typeof sessionUser.schoolId !== 'string' ||
          typeof sessionUser.email !== 'string'
        ) {
          throw new Error('Your staff session returned incomplete identity information. Please sign in again.');
        }
        if (active) setUser(sessionUser);

        const contextResponse = await fetch('/api/school-staff/attendance-context', {
          credentials: 'same-origin',
          cache: 'no-store'
        });
        const contextPayload = await contextResponse.json().catch(() => ({}));
        if (!contextResponse.ok || contextPayload.ok !== true || !contextPayload.data) {
          throw new Error(contextPayload.message || 'Your attendance responsibilities could not be verified.');
        }

        const verifiedScope = parseAttendanceContext(contextPayload.data, sessionUser);
        if (active) setScope(verifiedScope);
      } catch (cause) {
        if (active) {
          setError(cause instanceof Error
            ? cause.message
            : 'Unable to verify your staff access. Please refresh the page.');
        }
      } finally {
        if (active) setBusy(false);
      }
    }

    load();
    return () => { active = false; };
  }, []);

  function openDailyRegister() {
    if (attendanceOpening) return;
    setAttendanceOpening(true);
    window.setTimeout(() => window.location.assign('/staff/attendance'), 180);
  }

  async function logout() {
    setLogoutBusy(true);
    try {
      const response = await fetch('/api/school-staff/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'x-niw-csrf-token': readCsrfCookie() }
      });
      if (!response.ok) {
        throw new Error('Sign out could not be completed. Please refresh and try again.');
      }
      window.location.assign('/staff/login');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Sign out could not be completed.');
      setLogoutBusy(false);
    }
  }

  const effectiveAssignments = scope?.effectiveClassAssignments ?? [];
  const upcomingAssignments = scope?.upcomingClassAssignments ?? [];

  return (
    <main className="entry-page staff-workspace-page">
      <header className="entry-header">
        <Brand />
        <button className="button button--outline" type="button" onClick={logout} disabled={logoutBusy}>
          {logoutBusy ? 'Signing out…' : 'Sign out'}
        </button>
      </header>

      <section className="entry-card staff-workspace-card" aria-labelledby="staff-home-title">
        <div className="entry-step-label">STAFF PORTAL · SECURE WORKSPACE</div>

        {busy ? (
          <div className="staff-workspace-loading" role="status">
            <span className="staff-workspace-spinner" />
            Verifying your staff identity and class responsibilities…
          </div>
        ) : error ? (
          <div className="form-notice form-notice--error" role="alert">
            <h1>Staff access unavailable</h1>
            <p>{error}</p>
            <a href="/staff/login">Return to staff sign in</a>
          </div>
        ) : user && scope ? (
          <>
            <div className="staff-workspace-welcome">
              <div>
                <h1 id="staff-home-title">Welcome, {scope.staffName || user.email}</h1>
                <p>{scope.schoolName} <span>·</span> {scope.schoolCode}</p>
              </div>
              <div className="staff-identity-chip">
                <span>STAFF ID</span>
                <strong>{scope.staffId}</strong>
              </div>
            </div>

            <div className="staff-workspace-section-heading">
              <div>
                <span className="school-eyebrow">YOUR OPERATIONAL SCOPE</span>
                <h2>Class attendance responsibilities</h2>
                <p>Only classes assigned to your Staff ID are shown here. Access is checked by the server whenever this workspace is loaded.</p>
              </div>
            </div>

            <div className="staff-attendance-summary">
              <div><span>Effective assignments</span><strong>{effectiveAssignments.length}</strong></div>
              <div><span>Future assignments</span><strong>{upcomingAssignments.length}</strong></div>
              <div><span>Access checked</span><strong>{formatDate(scope.asOfDate)}</strong></div>
            </div>

            {effectiveAssignments.length === 0 ? (
              <div className="staff-workspace-empty">
                <span aria-hidden="true">◎</span>
                <h3>No effective Class Manager assignment</h3>
                <p>
                  Your staff account is active, but no Class Manager responsibility is currently effective.
                  {upcomingAssignments.length
                    ? ' Your future assignments are listed below and will become usable on their effective dates.'
                    : ' Contact your school administrator if you believe this is incorrect.'}
                </p>
              </div>
            ) : (
              <div className="staff-attendance-class-list">
                {effectiveAssignments.map(item => (
                  <article className="staff-attendance-class" key={item.assignmentId}>
                    <div className="staff-attendance-class-main">
                      <span className="staff-class-level">CLASS MANAGER</span>
                      <h3>{item.className}</h3>
                      <p>{item.academicYearName} <span>·</span> {item.termName}</p>
                      <small>{formatDate(item.startDate)} – {formatDate(item.endDate)}</small>
                    </div>
                    <div className="staff-attendance-class-access">
                      <span className="staff-access-status is-active">ACTIVE</span>
                      <span className="staff-access-note">Attendance access verified</span>
                    </div>
                  </article>
                ))}
              </div>
            )}

            {upcomingAssignments.length > 0 && (
              <section className="staff-attendance-upcoming" aria-labelledby="staff-upcoming-title">
                <h2 id="staff-upcoming-title">Upcoming responsibilities</h2>
                <p>Visible for planning only. These assignments do not grant attendance access before their effective dates.</p>
                {upcomingAssignments.map(item => (
                  <div key={item.assignmentId}>
                    <strong>{item.className}</strong>
                    <span>{item.academicYearName} · {item.termName}</span>
                    <span>Starts {formatDate(item.startDate)}</span>
                  </div>
                ))}
              </section>
            )}

            <div className="staff-workspace-next-step">
              <strong>Attendance workflow</strong>
              <p>Your identity and Class Manager scope are connected. Open the daily learner register for an effective class assignment. Future assignments remain visible but cannot be used early.</p>
              {effectiveAssignments.length > 0 ? (
                <button className="button button--primary staff-workspace-open-register" type="button" onClick={openDailyRegister} disabled={attendanceOpening} aria-busy={attendanceOpening}>{attendanceOpening?<><span className="staff-workspace-button-spinner" aria-hidden="true"/>Opening daily learner register…</>:"Open daily learner register"}</button>
              ) : (
                <span>No effective class assignment is available for attendance today.</span>
              )}
            </div>
          </>
        ) : (
          <div className="form-notice form-notice--error" role="alert">
            <h1>Staff workspace could not be displayed</h1>
            <p>The verified staff workspace did not return the information required to render this page.</p>
            <a href="/staff/login">Return to staff sign in</a>
          </div>
        )}
      </section>

      <footer className="entry-footer">NiW School Manager PLUG · Your school, your private workspace</footer>
    </main>
  );
}
