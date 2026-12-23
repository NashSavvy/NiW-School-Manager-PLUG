import { useEffect, useState } from 'react';
import Brand from '../components/Brand';
import '../styles/school-workspace.css';

type DashboardActivity = {
  action: string;
  module: string;
  summary: string;
  timestamp: string;
  outcome: string;
};

type DashboardSetupItem = {
  key: string;
  label: string;
  complete: boolean;
};

type SchoolDashboard = {
  school: {
    schoolId: string;
    schoolCode: string;
    schoolName: string;
    administratorEmail: string;
  };
  period: {
    academicYear: string;
    term: string;
    label: string;
  };
  metrics: {
    activeLearners: number;
    activeTeachers: number;
    activeClasses: number;
    feesAssessedGhs: number;
    feesCollectedGhs: number;
    outstandingFeesGhs: number;
  };
  setup: DashboardSetupItem[];
  recentActivity: DashboardActivity[];
};

function readCookie(name: string) {
  const part = document.cookie
    .split(';')
    .map((value) => value.trim())
    .find((value) => value.startsWith(name + '='));

  if (!part) return '';

  try {
    return decodeURIComponent(part.slice(name.length + 1));
  } catch {
    return part.slice(name.length + 1);
  }
}

function formatCurrency(amount: number) {
  return new Intl.NumberFormat('en-GH', {
    style: 'currency',
    currency: 'GHS',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount || 0);
}

function formatActivityDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat('en-GH', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export default function SchoolWorkspaceHome() {
  const [dashboard, setDashboard] = useState<SchoolDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let active = true;

    fetch('/api/school-admin/dashboard', {
      credentials: 'same-origin',
      cache: 'no-store',
    })
      .then(async (response) => {
        const payload = await response.json();

        if (!response.ok || payload.ok !== true) {
          const cause = new Error(payload.message || 'Your school dashboard could not be loaded.');
          (cause as Error & { status?: number }).status = response.status;
          throw cause;
        }

        if (active) {
          setDashboard(payload.data as SchoolDashboard);
        }
      })
      .catch((cause: Error & { status?: number }) => {
        if (!active) return;

        if (cause.status === 401 || cause.status === 403) {
          window.location.assign('/login');
          return;
        }

        setError(cause.message || 'Your school dashboard could not be loaded.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function logout() {
    setSigningOut(true);

    try {
      await fetch('/api/school-admin/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'X-Niw-Csrf-Token': readCookie('niw_school_csrf'),
        },
      });
    } finally {
      window.location.assign('/login');
    }
  }

  const completedSetup = dashboard?.setup.filter((item) => item.complete).length || 0;
  const totalSetup = dashboard?.setup.length || 0;

  return (
    <div className="school-shell">
      <aside className="school-sidebar">
        <div className="school-sidebar-brand">
          <Brand />
        </div>

        <div className="school-sidebar-label">WORKSPACE</div>
        <a className="school-nav-item is-active" href="/school">
          <span aria-hidden="true">⌂</span>
          Dashboard
        </a>

        <div className="school-sidebar-label school-sidebar-label--spaced">SCHOOL MANAGEMENT</div>
        <a className="school-nav-item" href="/school/learners">
          <span aria-hidden="true">♧</span>
          Learners
        </a>
        <a className="school-nav-item" href="/school/staff">
          <span aria-hidden="true">♙</span>
          Staff
        </a>
        <a className="school-nav-item" href="/school/academics">
          <span aria-hidden="true">▤</span>
          Academics
        </a>
        <a className="school-nav-item" href="/school/attendance">
          <span aria-hidden="true">◷</span>
          Attendance
        </a>
        <a className="school-nav-item" href="/school/finance">
          <span aria-hidden="true">₵</span>
          Fees and Finance
        </a>
        <a className="school-nav-item" href="/school/reports">
          <span aria-hidden="true">▥</span>
          Reports
        </a>

        <div className="school-sidebar-footer">
          <span className="school-user-avatar">
            {dashboard?.school.administratorEmail.slice(0, 1).toUpperCase() || 'A'}
          </span>
          <div className="school-user-details">
            <strong>{dashboard?.school.administratorEmail || 'School Administrator'}</strong>
            <small>School Administrator</small>
          </div>
        </div>
      </aside>

      <main className="school-main">
        <header className="school-topbar">
          <div>
            <span className="school-topbar-label">SCHOOL WORKSPACE</span>
            <strong>{dashboard?.school.schoolCode || 'Secure school access'}</strong>
          </div>
          <button
            type="button"
            className="button button--outline button--small"
            onClick={() => void logout()}
            disabled={signingOut}
          >
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </header>

        <div className="school-content">
          {loading ? (
            <div className="school-loading">
              <span className="school-loading-mark">NiW</span>
              <p>Loading your school dashboard…</p>
            </div>
          ) : error ? (
            <div className="school-error-panel">
              <strong>Dashboard unavailable</strong>
              <p>{error}</p>
              <button type="button" className="button button--primary" onClick={() => window.location.reload()}>
                Try again
              </button>
            </div>
          ) : dashboard ? (
            <>
              <section className="school-welcome">
                <div>
                  <span className="school-eyebrow">SCHOOL OVERVIEW</span>
                  <h1>Welcome to {dashboard.school.schoolName}</h1>
                  <p>Your school's management workspace is ready. Use this dashboard to monitor key school information.</p>
                </div>
                <div className="school-period-card">
                  <small>ACADEMIC PERIOD</small>
                  <strong>{dashboard.period.label}</strong>
                  <span>{dashboard.period.term ? 'Current term' : 'Period not yet configured'}</span>
                </div>
              </section>

              <section className="school-metric-grid" aria-label="School summary">
                <article className="school-metric-card">
                  <span className="school-metric-icon">♧</span>
                  <small>ACTIVE LEARNERS</small>
                  <strong>{dashboard.metrics.activeLearners.toLocaleString('en-GH')}</strong>
                  <span>Currently enrolled learners</span>
                </article>
                <article className="school-metric-card">
                  <span className="school-metric-icon">♙</span>
                  <small>ACTIVE TEACHERS</small>
                  <strong>{dashboard.metrics.activeTeachers.toLocaleString('en-GH')}</strong>
                  <span>Currently active teachers</span>
                </article>
                <article className="school-metric-card">
                  <span className="school-metric-icon">▤</span>
                  <small>ACTIVE CLASSES</small>
                  <strong>{dashboard.metrics.activeClasses.toLocaleString('en-GH')}</strong>
                  <span>Configured school classes</span>
                </article>
                <article className="school-metric-card">
                  <span className="school-metric-icon">₵</span>
                  <small>FEES COLLECTED</small>
                  <strong>{formatCurrency(dashboard.metrics.feesCollectedGhs)}</strong>
                  <span>Confirmed ledger credits for the selected period</span>
                </article>
              </section>

              <section className="school-dashboard-grid">
                <article className="school-panel">
                  <div className="school-panel-heading">
                    <div>
                      <h2>School setup</h2>
                      <p>Complete these essentials as you configure the workspace.</p>
                    </div>
                    <span className="school-progress-count">{completedSetup}/{totalSetup}</span>
                  </div>

                  <div className="school-progress-track">
                    <span style={{ width: totalSetup ? (completedSetup / totalSetup) * 100 + '%' : '0%' }} />
                  </div>

                  <div className="school-setup-list">
                    {dashboard.setup.map((item) => (
                      <div className="school-setup-item" key={item.key}>
                        <span className={item.complete ? 'school-setup-check is-complete' : 'school-setup-check'}>
                          {item.complete ? '✓' : ''}
                        </span>
                        <span>{item.label}</span>
                        <small>{item.complete ? 'Complete' : 'Pending'}</small>
                      </div>
                    ))}
                  </div>
                </article>

                <article className="school-panel">
                  <div className="school-panel-heading">
                    <div>
                      <h2>Financial snapshot</h2>
                      <p>Based on posted entries in the learner fee ledger.</p>
                    </div>
                  </div>
                  <div className="school-finance-line">
                    <span>Fees assessed</span>
                    <strong>{formatCurrency(dashboard.metrics.feesAssessedGhs)}</strong>
                  </div>
                  <div className="school-finance-line">
                    <span>Total arrears</span>
                    <strong>{formatCurrency(dashboard.metrics.outstandingFeesGhs)}</strong>
                  </div>
                  <div className="school-finance-line">
                    <span>Fees collected</span>
                    <strong>{formatCurrency(dashboard.metrics.feesCollectedGhs)}</strong>
                  </div>
                  <div className="school-finance-note">
                    Period: {dashboard.period.label}. Only posted ledger entries are included.
                  </div>
                </article>

                <article className="school-panel school-activity-panel">
                  <div className="school-panel-heading">
                    <div>
                      <h2>Recent activity</h2>
                      <p>Latest recorded actions in this school workspace.</p>
                    </div>
                  </div>

                  {dashboard.recentActivity.length === 0 ? (
                    <div className="school-empty-state">
                      No school activities have been recorded yet.
                    </div>
                  ) : (
                    <div className="school-activity-list">
                      {dashboard.recentActivity.map((activity, index) => (
                        <div className="school-activity-item" key={activity.timestamp + '-' + index}>
                          <span className="school-activity-dot" />
                          <div>
                            <strong>{activity.action.replaceAll('_', ' ')}</strong>
                            <p>{activity.summary || activity.module}</p>
                            <small>{formatActivityDate(activity.timestamp)}</small>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </article>

                <article className="school-panel school-identity-panel">
                  <div className="school-panel-heading">
                    <div>
                      <h2>School identity</h2>
                      <p>Your official workspace identifiers.</p>
                    </div>
                  </div>
                  <div className="school-identity-row">
                    <small>School name</small>
                    <strong>{dashboard.school.schoolName}</strong>
                  </div>
                  <div className="school-identity-row">
                    <small>School Code</small>
                    <strong>{dashboard.school.schoolCode}</strong>
                  </div>
                  <div className="school-identity-row">
                    <small>School ID</small>
                    <strong>{dashboard.school.schoolId}</strong>
                  </div>
                  <div className="school-identity-row">
                    <small>Administrator</small>
                    <strong>{dashboard.school.administratorEmail}</strong>
                  </div>
                </article>
              </section>
            </>
          ) : null}
        </div>
      </main>
    </div>
  );
}
