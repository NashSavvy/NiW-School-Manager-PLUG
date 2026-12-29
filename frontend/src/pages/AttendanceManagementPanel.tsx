import { useState } from 'react';
import '../styles/school-workspace.css';

type AttendanceView = 'oversight' | 'managers' | 'staff' | 'calendar' | 'reports' | 'settings';

const VIEWS: { id: AttendanceView; label: string; description: string }[] = [
  { id: 'oversight', label: 'Learner oversight', description: 'Class registers and review' },
  { id: 'managers', label: 'Class Manager control', description: 'Assign, change and withdraw' },
  { id: 'staff', label: 'Staff attendance', description: 'Staff presence monitoring' },
  { id: 'calendar', label: 'School-day calendar', description: 'Open days and closures' },
  { id: 'reports', label: 'Attendance reports', description: 'Summaries and trends' },
  { id: 'settings', label: 'Attendance settings', description: 'Rules and permissions' }
];

const LEARNER_COLUMNS = ['Date', 'Class', 'Assigned Class Manager', 'Register status', 'Present', 'Absent', 'Late', 'Excused', 'Completion', 'Action'];
const STAFF_COLUMNS = ['Date', 'Staff ID', 'Staff name', 'Department / role', 'Attendance status', 'Recorded time', 'Review status'];

function EmptyRegister({ title, message, columns }: { title: string; message: string; columns: string[] }) {
  return (
    <div className="attendance-table-wrap">
      <table className="attendance-table">
        <thead><tr>{columns.map((column) => <th key={column}>{column}</th>)}</tr></thead>
        <tbody><tr><td colSpan={columns.length}><div className="attendance-empty"><span aria-hidden="true">▤</span><strong>{title}</strong><p>{message}</p></div></td></tr></tbody>
      </table>
    </div>
  );
}

function AttendanceStat({ label, value = '—', detail }: { label: string; value?: string; detail: string }) {
  return <article className="attendance-stat"><span>{label}</span><strong>{value}</strong><small>{detail}</small></article>;
}

export default function AttendanceManagementPanel() {
  const [activeView, setActiveView] = useState<AttendanceView>('oversight');

  return (
    <div className="attendance-workspace">
      <div className="school-module-breadcrumb"><a href="/school">Dashboard</a><span>/</span><span>Attendance Management</span></div>

      <section className="school-module-heading attendance-heading">
        <div>
          <span className="school-eyebrow">SCHOOL MANAGEMENT / ATTENDANCE</span>
          <h1>Attendance Management</h1>
          <p>Assign attendance responsibility, monitor class registers, review exceptions and make school-level attendance decisions.</p>
        </div>
      </section>

      <div className="school-module-notice attendance-preview-notice">
        <strong><span className="attendance-notice-dot" /> Administrator workspace — data connection pending</strong>
        <span>
          This area is for school administration, setup, monitoring, review and decisions. Teachers assigned as Class Managers complete the daily learner registers from their staff login. No school records are being loaded, created or changed in this preview.
        </span>
      </div>

      <section className="attendance-stat-grid" aria-label="Attendance administration overview">
        <AttendanceStat label="School attendance days" detail="Confirmed open instructional days" />
        <AttendanceStat label="Class registers received" detail="Submitted by assigned Class Managers" />
        <AttendanceStat label="Registers awaiting action" detail="Not submitted or returned for correction" />
        <AttendanceStat label="Classes with active managers" detail="Based on effective staff assignments" />
      </section>

      <section className="attendance-filter-panel" aria-label="Attendance filters">
        <div className="attendance-filter-heading">
          <div><strong>Administrative review period</strong><small>Filters will use the school’s Academic Setup and staff responsibility records.</small></div>
          <span className="attendance-connection-state">Awaiting data connection</span>
        </div>
        <div className="attendance-filter-grid">
          <label>Academic year<select disabled defaultValue=""><option value="">Select academic year</option></select></label>
          <label>Term<select disabled defaultValue=""><option value="">Select term</option></select></label>
          <label>Review date / range<input type="date" disabled /></label>
          <label>Class / department<select disabled defaultValue=""><option value="">All classes and departments</option></select></label>
        </div>
      </section>

      <nav className="attendance-view-tabs" aria-label="Attendance administration sections">
        {VIEWS.map((view) => (
          <button type="button" key={view.id} className={activeView === view.id ? 'attendance-view-tab is-active' : 'attendance-view-tab'} aria-pressed={activeView === view.id} onClick={() => setActiveView(view.id)}>
            <strong>{view.label}</strong><small>{view.description}</small>
          </button>
        ))}
      </nav>

      {activeView === 'oversight' && (
        <section className="school-panel attendance-section">
          <div className="school-panel-heading">
            <div><h2>Learner attendance — administrative oversight</h2><p>Monitor the daily registers submitted by Class Managers. The administrator reviews and acts on exceptions; this is not the teacher’s marking screen.</p></div>
            <span className="school-module-count">0 registers</span>
          </div>
          <div className="attendance-admin-principle">
            <span aria-hidden="true">i</span>
            <div><strong>Who records attendance?</strong><p>The Class Manager assigned to each class marks the learners from their staff login. Management controls who holds that responsibility here and in Staff Management.</p></div>
          </div>
          <div className="attendance-workflow-strip">
            <div><span>01</span><strong>Class Manager records</strong><small>Assigned teacher marks each learner and submits the class register.</small></div>
            <div><span>02</span><strong>Administrator monitors</strong><small>Review submission, completeness, absences and late patterns.</small></div>
            <div><span>03</span><strong>Management decides</strong><small>Follow up, return a register for correction or approve the record.</small></div>
          </div>
          <div className="attendance-register-toolbar">
            <div><strong>Class register monitoring</strong><small>Review register status, assigned manager, attendance totals and exceptions by class and date.</small></div>
            <div className="attendance-register-actions"><button type="button" className="button button--outline button--small" disabled>Export review</button></div>
          </div>
          <EmptyRegister columns={LEARNER_COLUMNS} title="No class registers are connected yet" message="Submitted class registers will appear here with the responsible Class Manager, submission time, attendance totals, completion status and management review actions." />
          <div className="attendance-rule-grid">
            <div><strong>Management review actions</strong><p>Review submitted register · flag unusual absence patterns · return an entry for correction with a reason · approve for official reporting.</p></div>
            <div><strong>Register integrity</strong><p>Unsubmitted or missing registers remain outstanding, not zero attendance. A missing learner entry is not silently converted into an absence.</p></div>
          </div>
        </section>
      )}

      {activeView === 'managers' && (
        <section className="school-panel attendance-section">
          <div className="school-panel-heading">
            <div><h2>Class Manager responsibility control</h2><p>Management assigns the class attendance responsibility to an eligible staff member. The assignment determines which class registers appear in that staff member’s login.</p></div>
            <span className="attendance-connection-state">Assignment service required</span>
          </div>
          <div className="attendance-manager-explainer">
            <div><strong>Management assigns</strong><p>Select a teaching staff member, class, academic year, term scope and effective dates. The assignment is linked to the staff member’s permanent Staff ID.</p></div>
            <div><strong>Staff login receives the duty</strong><p>Only the currently authorised Class Manager sees the class attendance register and can record or submit attendance for that class.</p></div>
            <div><strong>Management retains control</strong><p>Reassign, suspend, end or withdraw the responsibility when needed. A replacement takes effect on its approved start date.</p></div>
          </div>
          <div className="attendance-manager-toolbar">
            <div><strong>Class Manager assignments</strong><small>One effective manager per class at a time. Non-overlapping future assignments can be scheduled.</small></div>
            <button type="button" className="button button--primary button--small" disabled title="Assignment controls will be enabled after the management service is connected.">Assign Class Manager</button>
          </div>
          <EmptyRegister
            columns={['Class', 'Assigned staff member', 'Staff ID', 'Academic year / term', 'Effective dates', 'Assignment status', 'Management action']}
            title="Class Manager assignments will appear here"
            message="The assignment ledger will show current, scheduled, suspended and ended responsibilities, including who assigned or changed each responsibility and why."
          />
          <div className="attendance-rule-grid">
            <div><strong>Reassignment is controlled, not overwritten</strong><p>End the previous responsibility with an effective date and reason, then create the replacement assignment. Preserve both records and their history.</p></div>
            <div><strong>Access follows the effective assignment</strong><p>Future assignments are visible to management but do not grant early access. Ended, suspended, expired or out-of-scope assignments cannot open the class register.</p></div>
          </div>
          <div className="attendance-manager-audit"><strong>Required audit trail</strong><p>Class · previous manager · new manager · effective date · academic period · action taken · reason · authorised administrator · timestamp.</p></div>
        </section>
      )}

      {activeView === 'staff' && (
        <section className="school-panel attendance-section">
          <div className="school-panel-heading"><div><h2>Staff attendance monitoring</h2><p>Review attendance for teaching and non-teaching staff. This is separate from the Class Manager’s learner register.</p></div><span className="school-module-count">0 records</span></div>
          <div className="attendance-workflow-strip attendance-workflow-strip--staff">
            <div><span>01</span><strong>Staff attendance is recorded</strong><small>Through the authorised staff attendance process.</small></div>
            <div><span>02</span><strong>Management monitors</strong><small>Review daily presence, lateness and absences.</small></div>
            <div><span>03</span><strong>Management follows up</strong><small>Review exceptions and maintain staff attendance history.</small></div>
          </div>
          <div className="attendance-register-toolbar"><div><strong>Staff attendance review</strong><small>Staff attendance is not mixed with learner attendance or class-manager assignment records.</small></div><button type="button" className="button button--outline button--small" disabled>Export review</button></div>
          <EmptyRegister columns={STAFF_COLUMNS} title="Staff attendance is not connected yet" message="Staff attendance records will appear here after the staff attendance workflow and backend service are implemented." />
        </section>
      )}

      {activeView === 'calendar' && (
        <section className="school-panel attendance-section">
          <div className="school-panel-heading"><div><h2>School attendance calendar</h2><p>Management defines the official school days used for register monitoring and terminal report calculations.</p></div><button type="button" className="button button--outline button--small" disabled>Manage school days</button></div>
          <div className="attendance-calendar-intro"><div><strong>School-day register</strong><p>Open days, closed days, holidays, exceptional closures and half days will be maintained here.</p></div><span className="attendance-calendar-legend"><i className="is-open" /> Open day <i className="is-closed" /> Closed day <i className="is-half" /> Half day</span></div>
          <div className="attendance-calendar-empty"><span aria-hidden="true">▦</span><strong>School calendar is awaiting academic data</strong><p>Calendar dates will be generated from the selected academic year and term. School-wide, education-level and class-specific exceptions can be applied where authorised.</p></div>
          <div className="attendance-calendar-rules">
            <div><strong>Countable days</strong><p>Only confirmed open instructional days and approved half days contribute to the attendance denominator.</p></div>
            <div><strong>Non-instructional days</strong><p>Weekends, holidays and closed days are excluded. A class-specific closure can override the school-wide calendar.</p></div>
          </div>
        </section>
      )}

      {activeView === 'reports' && (
        <section className="school-panel attendance-section">
          <div className="school-panel-heading"><div><h2>Attendance reports and management review</h2><p>Analyse attendance by learner, class, Class Manager, staff member, academic year and term.</p></div><button type="button" className="button button--outline button--small" disabled>Export report</button></div>
          <div className="attendance-report-grid">
            <article><span>Learner attendance summary</span><strong>—</strong><small>By learner, class and term</small></article>
            <article><span>Class attendance summary</span><strong>—</strong><small>Daily and period totals</small></article>
            <article><span>Class Manager submission rate</span><strong>—</strong><small>Registers submitted on time</small></article>
            <article><span>Outstanding registers</span><strong>—</strong><small>Missing and returned registers</small></article>
          </div>
          <div className="attendance-report-integration">
            <div><span className="attendance-report-icon">↗</span><div><strong>Learner terminal academic report</strong><p>Approved learner attendance will feed the terminal academic report using the learner’s permanent Learner ID.</p></div></div>
            <div className="attendance-report-example"><small>Planned report-card field</small><strong>Number Attended / Total School Attendance Days</strong><span>Attendance percentage will be calculated from the approved attendance summary for that learner and term.</span></div>
          </div>
          <div className="attendance-audit-note"><strong>Report integrity</strong><p>Missing registers and missing learner entries remain unrecorded, not absent. Present and Late count as attended; Excused and Absent remain separately identifiable. Only approved records feed official summaries. Published report cards retain the attendance figures used at publication time.</p></div>
        </section>
      )}

      {activeView === 'settings' && (
        <section className="school-panel attendance-section">
          <div className="school-panel-heading"><div><h2>Attendance policy and permissions</h2><p>Management defines school-wide attendance rules and the boundaries within which staff may operate.</p></div><span className="attendance-connection-state">Settings not connected</span></div>
          <div className="attendance-settings-grid">
            <label>Attendance mode<select disabled defaultValue=""><option value="">Select attendance mode</option><option>Daily</option><option>By session</option></select><small>Determines whether learners are marked once per school day or for each configured session.</small></label>
            <label>Default attendance session<select disabled defaultValue=""><option value="">Select default session</option><option>Full school day</option><option>Morning</option><option>Afternoon</option></select><small>Used as the default session when a Class Manager opens a register.</small></label>
            <label>Attendance threshold (%)<input type="number" min="0" max="100" disabled placeholder="Set school threshold" /><small>Optional threshold for attendance monitoring and alerts.</small></label>
          </div>
          <div className="attendance-settings-toggles">
            <label><input type="checkbox" disabled /> Allow Late status <small>Enable or disable the Late attendance status.</small></label>
            <label><input type="checkbox" disabled /> Allow Excused status <small>Enable or disable Excused attendance with a recorded reason.</small></label>
          </div>
          <div className="attendance-settings-access">
            <div><strong>Role-based access</strong><p>School administrators manage assignments, calendars, review and policy. Class Managers record attendance only for their currently assigned class and effective period.</p></div>
            <div><strong>Correction and approval policy</strong><p>Teachers submit registers. Management may review, approve or return them for correction. Corrections retain original value, revised value, reason, actor and timestamp.</p></div>
          </div>
          <div className="attendance-settings-footnote">These controls are for workflow review only. No attendance policy, assignment or permission can be changed until the relevant services are connected.</div>
        </section>
      )}

      <section className="attendance-capability-panel">
        <div className="school-panel-heading"><div><h2>Governance and accountability</h2><p>Core rules governing the administrator and Class Manager responsibilities.</p></div></div>
        <div className="attendance-capability-grid">
          <div><strong>Administrator authority</strong><p>Assign, reassign, suspend, end and review Class Manager responsibilities; monitor all class registers within the school.</p></div>
          <div><strong>Class Manager scope</strong><p>Record and submit learner attendance only for the class and period explicitly assigned to that staff member.</p></div>
          <div><strong>Traceable decisions</strong><p>Assignment changes, register approvals, returns and corrections retain the responsible user, reason and timestamp.</p></div>
          <div><strong>Official reporting</strong><p>Only approved attendance records feed learner summaries and terminal academic reports.</p></div>
        </div>
      </section>
    </div>
  );
}
