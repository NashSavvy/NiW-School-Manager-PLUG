import { useEffect, useState } from 'react';
import Brand from '../components/Brand';
import '../styles/school-workspace.css';

type ModuleKey = 'learners' | 'staff' | 'academics' | 'attendance' | 'finance' | 'reports';

type ModuleDefinition = {
  title: string;
  eyebrow: string;
  description: string;
  singular: string;
  primaryAction: string;
  stats: string[];
  columns: string[];
  guidance: string[];
};

const MODULES: Record<ModuleKey, ModuleDefinition> = {
  learners: {
    title: 'Learner Management',
    eyebrow: 'SCHOOL MANAGEMENT / LEARNERS',
    description: 'Manage learner profiles, admissions, enrolment, class placement and learner records.',
    singular: 'learner',
    primaryAction: 'Register learner',
    stats: ['Total learners', 'Active learners', 'New admissions', 'Awaiting placement'],
    columns: ['Learner ID', 'Learner name', 'Class', 'Gender', 'Admission date', 'Status'],
    guidance: [
      'Register a new learner and capture their admission details.',
      'Maintain a permanent Learner ID throughout the learner’s school journey.',
      'Manage class placement, guardian contacts and enrolment status.',
      'Keep learner records available to academics, attendance, finance and reports.'
    ]
  },
  staff: {
    title: 'Staff Management',
    eyebrow: 'SCHOOL MANAGEMENT / STAFF',
    description: 'Maintain teacher and non-teaching staff profiles, assignments and employment records.',
    singular: 'staff member',
    primaryAction: 'Add staff member',
    stats: ['Total staff', 'Active teachers', 'Non-teaching staff', 'On leave'],
    columns: ['Staff ID', 'Staff name', 'Staff category', 'Role', 'Assigned classes', 'Status'],
    guidance: [
      'Create staff profiles with permanent staff identifiers.',
      'Record qualifications, contacts and employment information.',
      'Assign teachers to classes and subjects.',
      'Maintain active, inactive and leave status history.'
    ]
  },
  academics: {
    title: 'Academics and Assessments',
    eyebrow: 'SCHOOL MANAGEMENT / ACADEMICS',
    description: 'Configure academic years, terms, classes, subjects, assessment structures and results.',
    singular: 'academic record',
    primaryAction: 'Set up academics',
    stats: ['Academic years', 'Current term', 'Classes', 'Subjects'],
    columns: ['Academic year', 'Term', 'Class', 'Subject', 'Assessment scheme', 'Status'],
    guidance: [
      'Configure academic years and terms before recording academic activity.',
      'Set up classes, subjects and teacher-subject assignments.',
      'Define assessment components, grading scales and promotion rules.',
      'Capture, review and approve learner assessment results.'
    ]
  },
  attendance: {
    title: 'Attendance Management',
    eyebrow: 'SCHOOL MANAGEMENT / ATTENDANCE',
    description: 'Record and monitor learner and staff attendance by date, class and academic period.',
    singular: 'attendance session',
    primaryAction: 'Record attendance',
    stats: ['School days', 'Learner attendance', 'Absences', 'Staff attendance'],
    columns: ['Date', 'Class / department', 'Person', 'Attendance status', 'Recorded by', 'Notes'],
    guidance: [
      'Record daily attendance by class and school day.',
      'Track present, absent, late and excused attendance statuses.',
      'Review attendance summaries by learner, class and term.',
      'Use approved attendance records in reports and school monitoring.'
    ]
  },
  finance: {
    title: 'Fees and Finance',
    eyebrow: 'SCHOOL MANAGEMENT / FEES AND FINANCE',
    description: 'Manage fee schedules, learner accounts, payments, receipts, arrears and financial reporting.',
    singular: 'financial transaction',
    primaryAction: 'Record payment',
    stats: ['Fees assessed', 'Fees collected', 'Total arrears', 'Unallocated payments'],
    columns: ['Transaction ID', 'Learner ID', 'Learner name', 'Fee category', 'Debit', 'Credit', 'Status'],
    guidance: [
      'Configure fee schedules by academic year, term and class.',
      'Maintain each learner’s account using their permanent Learner ID.',
      'Record payments and issue traceable receipts.',
      'Calculate arrears from posted ledger entries and preserve reversals and adjustments.'
    ]
  },
  reports: {
    title: 'Reports and Analytics',
    eyebrow: 'SCHOOL MANAGEMENT / REPORTS',
    description: 'Generate reliable school reports from approved academic, attendance and finance records.',
    singular: 'report',
    primaryAction: 'Create report',
    stats: ['Academic reports', 'Attendance reports', 'Finance reports', 'Available report types'],
    columns: ['Report name', 'Module', 'Academic year', 'Term', 'Generated on', 'Status'],
    guidance: [
      'Generate learner report cards and class performance summaries.',
      'Review attendance by learner, class, date range and term.',
      'Produce fee statements, arrears lists and collection summaries.',
      'Filter reports by academic year, term, class, fee category and learner.'
    ]
  }
};

const NAVIGATION: Array<{ key: ModuleKey; label: string; icon: string }> = [
  { key: 'learners', label: 'Learners', icon: '♧' },
  { key: 'staff', label: 'Staff', icon: '♙' },
  { key: 'academics', label: 'Academics', icon: '▤' },
  { key: 'attendance', label: 'Attendance', icon: '◷' },
  { key: 'finance', label: 'Fees and Finance', icon: '₵' },
  { key: 'reports', label: 'Reports', icon: '▥' }
];

function isModuleKey(value: string): value is ModuleKey {
  return Object.prototype.hasOwnProperty.call(MODULES, value);
}

export default function SchoolModuleWorkspace({ moduleKey }: { moduleKey: string }) {
  const [administratorEmail, setAdministratorEmail] = useState('School Administrator');
  const [schoolName, setSchoolName] = useState('School Workspace');
  const [schoolCode, setSchoolCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    fetch('/api/school-admin/session', {
      credentials: 'same-origin',
      cache: 'no-store'
    })
      .then(async (response) => {
        const payload = await response.json();

        if (!response.ok || payload.ok !== true) {
          const cause = new Error(payload.message || 'Your school session could not be verified.');
          (cause as Error & { status?: number }).status = response.status;
          throw cause;
        }

        if (!active) return;

        setAdministratorEmail(payload.user.email || 'School Administrator');
        setSchoolName(payload.user.schoolName || 'School Workspace');
        setSchoolCode(payload.user.schoolCode || '');
      })
      .catch((cause: Error & { status?: number }) => {
        if (!active) return;

        if (cause.status === 401 || cause.status === 403) {
          window.location.assign('/login');
          return;
        }

        setError(cause.message || 'Your school session could not be verified.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const module = isModuleKey(moduleKey) ? MODULES[moduleKey] : null;

  if (!module) {
    return (
      <main className="school-module-error">
        <h1>Module not found</h1>
        <a className="button button--primary" href="/school">Return to dashboard</a>
      </main>
    );
  }

  return (
    <div className="school-shell">
      <aside className="school-sidebar">
        <div className="school-sidebar-brand">
          <Brand />
        </div>

        <div className="school-sidebar-label">WORKSPACE</div>
        <a className="school-nav-item" href="/school">
          <span aria-hidden="true">⌂</span>
          Dashboard
        </a>

        <div className="school-sidebar-label school-sidebar-label--spaced">SCHOOL MANAGEMENT</div>
        {NAVIGATION.map((item) => (
          <a
            className={item.key === moduleKey ? 'school-nav-item is-active' : 'school-nav-item'}
            href={'/school/' + item.key}
            key={item.key}
            aria-current={item.key === moduleKey ? 'page' : undefined}
          >
            <span aria-hidden="true">{item.icon}</span>
            {item.label}
          </a>
        ))}

        <div className="school-sidebar-footer">
          <span className="school-user-avatar">{administratorEmail.slice(0, 1).toUpperCase()}</span>
          <div className="school-user-details">
            <strong>{administratorEmail}</strong>
            <small>School Administrator</small>
          </div>
        </div>
      </aside>

      <main className="school-main">
        <header className="school-topbar">
          <div>
            <span className="school-topbar-label">SCHOOL WORKSPACE</span>
            <strong>{schoolCode || schoolName}</strong>
          </div>
          <span className="school-module-preview-label">MODULE SETUP / PREVIEW</span>
        </header>

        <div className="school-content">
          {loading ? (
            <div className="school-loading">
              <span className="school-loading-mark">NiW</span>
              <p>Verifying your school session…</p>
            </div>
          ) : error ? (
            <div className="school-error-panel">
              <strong>School workspace unavailable</strong>
              <p>{error}</p>
              <button type="button" className="button button--primary" onClick={() => window.location.reload()}>
                Try again
              </button>
            </div>
          ) : (
            <>
              <div className="school-module-breadcrumb">
                <a href="/school">Dashboard</a>
                <span>/</span>
                <span>{module.title}</span>
              </div>

              <section className="school-module-heading">
                <div>
                  <span className="school-eyebrow">{module.eyebrow}</span>
                  <h1>{module.title}</h1>
                  <p>{module.description}</p>
                </div>
                <button type="button" className="button button--primary" disabled title="This action will be enabled after the module data service is connected.">
                  {module.primaryAction}
                </button>
              </section>

              <div className="school-module-notice">
                <strong>Interface ready — data connection pending</strong>
                <span>
                  This module is open for layout and workflow review. No school records are being displayed or created yet.
                  Data entry and save actions will be enabled after the required backend and Apps Script services are connected.
                </span>
              </div>

              <section className="school-module-stat-grid" aria-label={module.title + ' summary'}>
                {module.stats.map((label, index) => (
                  <article className="school-module-stat" key={label}>
                    <small>{label}</small>
                    <strong>—</strong>
                    <span>{index === 0 ? 'Awaiting school data' : 'Not yet connected'}</span>
                  </article>
                ))}
              </section>

              <section className="school-panel school-module-records">
                <div className="school-panel-heading">
                  <div>
                    <h2>{module.title} records</h2>
                    <p>Records will appear here when this module is connected to the school workbook.</p>
                  </div>
                  <span className="school-module-count">0 records</span>
                </div>

                <div className="school-module-toolbar">
                  <input type="search" placeholder={'Search ' + module.singular + ' records'} disabled aria-label="Search records" />
                  <select disabled aria-label="Filter records">
                    <option>All statuses</option>
                  </select>
                  <button type="button" className="button button--outline button--small" disabled>Export</button>
                </div>

                <div className="school-module-table-wrap">
                  <table className="school-module-table">
                    <thead>
                      <tr>
                        {module.columns.map((column) => <th key={column}>{column}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td colSpan={module.columns.length}>
                          <div className="school-module-empty">
                            <span aria-hidden="true">▤</span>
                            <strong>No {module.title.toLowerCase()} records yet</strong>
                            <p>The table structure is prepared. Records will load after the module’s data service is implemented.</p>
                          </div>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="school-panel school-module-guidance">
                <div className="school-panel-heading">
                  <div>
                    <h2>What this module will cover</h2>
                    <p>Planned capabilities for {schoolName}.</p>
                  </div>
                </div>
                <div className="school-module-guidance-grid">
                  {module.guidance.map((item, index) => (
                    <div className="school-module-guidance-item" key={item}>
                      <span>{String(index + 1).padStart(2, '0')}</span>
                      <p>{item}</p>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
