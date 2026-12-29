import { useState } from 'react';
import '../styles/school-workspace.css';

type AttendanceView = 'learners' | 'staff' | 'calendar' | 'reports' | 'settings';

const VIEWS: { id: AttendanceView; label: string; description: string }[] = [
  { id: 'learners', label: 'Learner attendance', description: 'Daily class register' },
  { id: 'staff', label: 'Staff attendance', description: 'Staff presence register' },
  { id: 'calendar', label: 'School-day calendar', description: 'Open days and closures' },
  { id: 'reports', label: 'Attendance reports', description: 'Summaries and trends' },
  { id: 'settings', label: 'Attendance settings', description: 'Rules and permissions' }
];

const LEARNER_COLUMNS = ['Learner ID', 'Learner name', 'Class', 'Attendance status', 'Time recorded', 'Recorded by', 'Notes'];
const STAFF_COLUMNS = ['Staff ID', 'Staff name', 'Department / role', 'Attendance status', 'Time recorded', 'Recorded by', 'Notes'];

function EmptyRegister({ title, message, columns }: { title: string; message: string; columns: string[] }) {
  return (
    <div className="attendance-table-wrap">
      <table className="attendance-table">
        <thead><tr>{columns.map((column) => <th key={column}>{column}</th>)}</tr></thead>
        <tbody>
          <tr>
            <td colSpan={columns.length}>
              <div className="attendance-empty">
                <span aria-hidden="true">▤</span>
                <strong>{title}</strong>
                <p>{message}</p>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function AttendanceStat({ label, value = '—', detail }: { label: string; value?: string; detail: string }) {
  return (
    <article className="attendance-stat">
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  );
}

export default function AttendanceManagementPanel() {
  const [activeView, setActiveView] = useState<AttendanceView>('learners');

  return (
    <div className="attendance-workspace">
      <div className="school-module-breadcrumb">
        <a href="/school">Dashboard</a><span>/</span><span>Attendance Management</span>
      </div>

      <section className="school-module-heading attendance-heading">
        <div>
          <span className="school-eyebrow">SCHOOL MANAGEMENT / ATTENDANCE</span>
          <h1>Attendance Management</h1>
          <p>Record, review and monitor learner and staff attendance against the school’s approved academic calendar.</p>
        </div>
        <button type="button" className="button button--primary" disabled title="Attendance entry will be enabled after the data services are connected.">
          Record attendance
        </button>
      </section>

      <div className="school-module-notice attendance-preview-notice">
        <strong><span className="attendance-notice-dot" /> Interface ready — data connection pending</strong>
        <span>
          This is a workflow and layout preview. No school attendance records are being loaded, created or changed.
          Recording, corrections, calendar updates and exports will be enabled after the attendance backend and Apps Script services are connected.
        </span>
      </div>

      <section className="attendance-stat-grid" aria-label="Attendance overview">
        <AttendanceStat label="School attendance days" detail="Confirmed open instructional days" />
        <AttendanceStat label="Learner attendance" detail="Present and late records" />
        <AttendanceStat label="Learner absences" detail="Approved absent records" />
        <AttendanceStat label="Staff attendance" detail="Staff attendance records" />
      </section>

      <section className="attendance-filter-panel" aria-label="Attendance filters">
        <div className="attendance-filter-heading">
          <div><strong>Attendance period</strong><small>Filters will use the school’s Academic Setup records.</small></div>
          <span className="attendance-connection-state">Awaiting data connection</span>
        </div>
        <div className="attendance-filter-grid">
          <label>Academic year<select disabled defaultValue=""><option value="">Select academic year</option></select></label>
          <label>Term<select disabled defaultValue=""><option value="">Select term</option></select></label>
          <label>Attendance date<input type="date" disabled /></label>
          <label>Class / department<select disabled defaultValue=""><option value="">Select class or department</option></select></label>
        </div>
      </section>

      <nav className="attendance-view-tabs" aria-label="Attendance sections">
        {VIEWS.map((view) => (
          <button
            type="button"
            key={view.id}
            className={activeView === view.id ? 'attendance-view-tab is-active' : 'attendance-view-tab'}
            aria-pressed={activeView === view.id}
            onClick={() => setActiveView(view.id)}
          >
            <strong>{view.label}</strong><small>{view.description}</small>
          </button>
        ))}
      </nav>

      {activeView === 'learners' && (
        <section className="school-panel attendance-section">
          <div className="school-panel-heading">
            <div><h2>Daily learner register</h2><p>One attendance record per learner, class, date and attendance session.</p></div>
            <span className="school-module-count">0 records</span>
          </div>
          <div className="attendance-workflow-strip">
            <div><span>01</span><strong>Select date and class</strong><small>Choose an active class and a valid school day.</small></div>
            <div><span>02</span><strong>Mark each learner</strong><small>Present, Absent, Late or Excused.</small></div>
            <div><span>03</span><strong>Review and submit</strong><small>Check omissions before submitting the register.</small></div>
          </div>
          <div className="attendance-register-toolbar">
            <div><strong>Class attendance register</strong><small>Missing entries remain unrecorded; they are not automatically treated as absences.</small></div>
            <div className="attendance-register-actions">
              <button type="button" className="button button--outline button--small" disabled>Mark all present</button>
              <button type="button" className="button button--primary button--small" disabled>Submit register</button>
            </div>
          </div>
          <EmptyRegister
            columns={LEARNER_COLUMNS}
            title="Learner register is not connected yet"
            message="Learners will appear here after the attendance service is connected. Each learner will be identified by their permanent Learner ID."
          />
          <div className="attendance-rule-grid">
            <div><strong>Attendance statuses</strong><p><span className="attendance-status-chip is-present">Present</span><span className="attendance-status-chip is-absent">Absent</span><span className="attendance-status-chip is-late">Late</span><span className="attendance-status-chip is-excused">Excused</span></p></div>
            <div><strong>Register safeguards</strong><p>Duplicate learner/date/session entries will be prevented. Changes after submission will require a reason and will remain traceable.</p></div>
          </div>
        </section>
      )}

      {activeView === 'staff' && (
        <section className="school-panel attendance-section">
          <div className="school-panel-heading">
            <div><h2>Daily staff register</h2><p>Record attendance for teaching and non-teaching staff separately from learner registers.</p></div>
            <span className="school-module-count">0 records</span>
          </div>
          <div className="attendance-workflow-strip attendance-workflow-strip--staff">
            <div><span>01</span><strong>Select attendance date</strong><small>Use a valid school working day.</small></div>
            <div><span>02</span><strong>Review staff list</strong><small>Active staff records from Staff Management.</small></div>
            <div><span>03</span><strong>Submit staff register</strong><small>Corrections are recorded in the audit history.</small></div>
          </div>
          <div className="attendance-register-toolbar">
            <div><strong>Staff attendance register</strong><small>Staff attendance is maintained independently of learner attendance.</small></div>
            <div className="attendance-register-actions"><button type="button" className="button button--primary button--small" disabled>Submit register</button></div>
          </div>
          <EmptyRegister
            columns={STAFF_COLUMNS}
            title="Staff register is not connected yet"
            message="Teaching and non-teaching staff will appear here after the staff attendance service is connected."
          />
        </section>
      )}

      {activeView === 'calendar' && (
        <section className="school-panel attendance-section">
          <div className="school-panel-heading">
            <div><h2>School attendance calendar</h2><p>Define which dates count as official school attendance days for each academic period.</p></div>
            <button type="button" className="button button--outline button--small" disabled>Manage school days</button>
          </div>
          <div className="attendance-calendar-intro">
            <div><strong>School-day register</strong><p>Open days, closed days, holidays, exceptional closures and half days will be maintained here.</p></div>
            <span className="attendance-calendar-legend"><i className="is-open" /> Open day <i className="is-closed" /> Closed day <i className="is-half" /> Half day</span>
          </div>
          <div className="attendance-calendar-empty">
            <span aria-hidden="true">▦</span>
            <strong>School calendar is awaiting academic data</strong>
            <p>Calendar dates will be generated from the selected academic year and term. School-wide, education-level and class-specific exceptions can be applied where authorised.</p>
          </div>
          <div className="attendance-calendar-rules">
            <div><strong>Countable days</strong><p>Only confirmed open instructional days and approved half days contribute to the attendance denominator.</p></div>
            <div><strong>Non-instructional days</strong><p>Weekends, holidays and closed days are excluded. A class-specific closure can override the school-wide calendar.</p></div>
          </div>
        </section>
      )}

      {activeView === 'settings' && (
        <section className="school-panel attendance-section">
          <div className="school-panel-heading">
            <div><h2>Attendance settings and permissions</h2><p>School-wide attendance rules will be configured here and applied consistently across attendance entry and reports.</p></div>
            <span className="attendance-connection-state">Settings not connected</span>
          </div>
          <div className="attendance-settings-grid">
            <label>Attendance mode<select disabled defaultValue=""><option value="">Select attendance mode</option><option>Daily</option><option>By session</option></select><small>Determines whether a learner is marked once per school day or for each configured session.</small></label>
            <label>Default attendance session<select disabled defaultValue=""><option value="">Select default session</option><option>Full school day</option><option>Morning</option><option>Afternoon</option></select><small>Used as the default session when a register is opened.</small></label>
            <label>Attendance threshold (%)<input type="number" min="0" max="100" disabled placeholder="Set school threshold" /><small>Optional threshold used for attendance monitoring and alerts.</small></label>
          </div>
          <div className="attendance-settings-toggles">
            <label><input type="checkbox" disabled /> Allow Late status <small>Enable or disable the Late attendance status.</small></label>
            <label><input type="checkbox" disabled /> Allow Excused status <small>Enable or disable Excused attendance with a recorded reason.</small></label>
          </div>
          <div className="attendance-settings-access">
            <div><strong>Permission controls</strong><p>Separate permissions will govern viewing, recording, correcting and exporting attendance. Access will be enforced by the backend and restricted to each user’s school and authorised class scope.</p></div>
            <div><strong>Correction and approval policy</strong><p>Submitted records will be corrected through a traceable revision process. The original entry, revised entry, reason, actor and timestamp will be retained for audit.</p></div>
          </div>
          <div className="attendance-settings-footnote">These controls are displayed for workflow review only. No attendance policy or permission setting can be changed until the attendance services are connected.</div>
        </section>
      )}

      {activeView === 'reports' && (
        <section className="school-panel attendance-section">
          <div className="school-panel-heading">
            <div><h2>Attendance reports and summaries</h2><p>Review attendance by learner, class, staff member, academic year and term.</p></div>
            <button type="button" className="button button--outline button--small" disabled>Export report</button>
          </div>
          <div className="attendance-report-grid">
            <article><span>Learner attendance summary</span><strong>—</strong><small>By learner, class and term</small></article>
            <article><span>Class attendance summary</span><strong>—</strong><small>Daily and period totals</small></article>
            <article><span>Staff attendance summary</span><strong>—</strong><small>By staff member and department</small></article>
            <article><span>Attendance register completion</span><strong>—</strong><small>Recorded and unrecorded school days</small></article>
          </div>
          <div className="attendance-report-integration">
            <div><span className="attendance-report-icon">↗</span><div><strong>Learner terminal academic report</strong><p>Approved learner attendance will feed the terminal academic report using the learner’s permanent Learner ID.</p></div></div>
            <div className="attendance-report-example"><small>Planned report-card field</small><strong>Number Attended / Total School Attendance Days</strong><span>Attendance percentage will be calculated from the approved attendance summary.</span></div>
          </div>
          <div className="attendance-audit-note"><strong>Report integrity</strong><p>Missing attendance is reported as unrecorded, not absent. Present and Late count as attended; Excused and Absent remain separately identifiable. Published report cards retain the attendance figures used at publication time.</p></div>
        </section>
      )}

      <section className="attendance-capability-panel">
        <div className="school-panel-heading"><div><h2>Attendance controls and accountability</h2><p>Operational controls planned for the connected module.</p></div></div>
        <div className="attendance-capability-grid">
          <div><strong>Role-based access</strong><p>View, record, correct and export permissions will be enforced by the backend and limited to each user’s school and authorised class scope.</p></div>
          <div><strong>Correction history</strong><p>Every correction will retain the original value, revised value, reason, user and timestamp.</p></div>
          <div><strong>Duplicate protection</strong><p>A learner or staff member cannot receive duplicate attendance entries for the same date and session.</p></div>
          <div><strong>Approved records</strong><p>Only submitted and approved attendance records will feed official summaries and published learner reports.</p></div>
        </div>
      </section>
    </div>
  );
}
