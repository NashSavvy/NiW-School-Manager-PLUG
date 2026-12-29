import { useEffect, useMemo, useState, type FormEvent } from 'react';
import '../styles/school-workspace.css';

type StaffRecord = {
  Staff_ID: string;
  Full_Name: string;
  Staff_Category: 'TEACHING' | 'NON_TEACHING';
  Staff_Status: string;
};
type ClassRecord = { Class_ID: string; Class_Name: string; Class_Status: string };
type AcademicYear = { Academic_Year_ID: string; Academic_Year_Name: string; Start_Date: string; End_Date: string; Is_Current?: boolean };
type AcademicTerm = { Term_ID: string; Academic_Year_ID: string; Term_Name: string; Start_Date: string; End_Date: string };
type ManagerAssignment = {
  Management_Assignment_ID: string;
  Staff_ID: string;
  Class_ID: string;
  Academic_Year_ID: string;
  Term_ID: string;
  Start_Date: string;
  End_Date: string;
  Assignment_Status: string;
  End_Reason?: string;
  Staff_Name?: string;
  Class_Name?: string;
  Academic_Year_Name?: string;
  Term_Name?: string;
  Supersedes_Assignment_ID?: string;
};
type Workspace = {
  staff: StaffRecord[];
  classes: ClassRecord[];
  academicYears: AcademicYear[];
  academicTerms: AcademicTerm[];
  classManagementAssignments: ManagerAssignment[];
};
type Mode = 'assign' | 'replace' | 'end' | 'suspend' | 'resume' | null;
type FormState = {
  staffId: string;
  classId: string;
  academicYearId: string;
  termId: string;
  startDate: string;
  endDate: string;
  previousEndDate: string;
  reason: string;
};
const emptyForm: FormState = {
  staffId: '', classId: '', academicYearId: '', termId: '',
  startDate: '', endDate: '', previousEndDate: '', reason: ''
};
const today = () => new Date().toISOString().slice(0, 10);

function csrfToken() {
  const item = document.cookie.split('; ').find((value) => value.startsWith('niw_school_csrf='));
  return item ? decodeURIComponent(item.split('=').slice(1).join('=')) : '';
}
async function schoolApi(url: string, method = 'GET', body?: Record<string, unknown>) {
  const response = await fetch(url, {
    method, credentials: 'same-origin', cache: 'no-store',
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(method !== 'GET' ? { 'X-Niw-Csrf-Token': csrfToken() } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const payload = await response.json();
  if (!response.ok || payload.ok !== true) {
    if (response.status === 401 || response.status === 403) window.location.assign('/login');
    throw new Error(payload.message || 'The Class Manager operation could not be completed.');
  }
  return payload.data;
}
function periodBounds(years: AcademicYear[], terms: AcademicTerm[], yearId: string, termId: string) {
  const year = years.find((item) => item.Academic_Year_ID === yearId);
  const term = terms.find((item) => item.Term_ID === termId && item.Academic_Year_ID === yearId);
  return { start: term?.Start_Date || year?.Start_Date || '', end: term?.End_Date || year?.End_Date || '' };
}
function assignmentState(item: ManagerAssignment) {
  if (String(item.Assignment_Status).toUpperCase() === 'SUSPENDED') return 'SUSPENDED';
  if (String(item.Assignment_Status).toUpperCase() !== 'ACTIVE') return String(item.Assignment_Status || 'INACTIVE').toUpperCase();
  if (item.Start_Date && item.Start_Date > today()) return 'SCHEDULED';
  if (item.End_Date && item.End_Date < today()) return 'EXPIRED';
  return 'ACTIVE';
}

export default function ClassManagerControlPanel() {
  const [workspace, setWorkspace] = useState<Workspace>({
    staff: [], classes: [], academicYears: [], academicTerms: [], classManagementAssignments: []
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<Mode>(null);
  const [selected, setSelected] = useState<ManagerAssignment | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load(showSpinner = true) {
    if (showSpinner) setLoading(true);
    try {
      const data = await schoolApi('/api/school-admin/staff') as Workspace;
      setWorkspace({
        staff: data.staff || [], classes: data.classes || [],
        academicYears: data.academicYears || [], academicTerms: data.academicTerms || [],
        classManagementAssignments: data.classManagementAssignments || []
      });
      return data;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Class Manager records could not be loaded.');
      return null;
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { void load(); }, []);

  const eligibleStaff = useMemo(
    () => workspace.staff.filter((item) => item.Staff_Category === 'TEACHING' && item.Staff_Status === 'ACTIVE'),
    [workspace.staff]
  );
  const activeAssignments = useMemo(
    () => workspace.classManagementAssignments.slice().sort((a, b) =>
      String(b.Start_Date || '').localeCompare(String(a.Start_Date || ''))),
    [workspace.classManagementAssignments]
  );
  const activeCount = activeAssignments.filter((item) => assignmentState(item) === 'ACTIVE').length;
  const scheduledCount = activeAssignments.filter((item) => assignmentState(item) === 'SCHEDULED').length;
  const suspendedCount = activeAssignments.filter((item) => assignmentState(item) === 'SUSPENDED').length;

  function openAssign() {
    const year = workspace.academicYears.find((item) => item.Is_Current) || workspace.academicYears[0];
    const bounds = year ? periodBounds(workspace.academicYears, workspace.academicTerms, year.Academic_Year_ID, '') : { start: '', end: '' };
    setSelected(null);
    setError('');
    setNotice('');
    setForm({ ...emptyForm, academicYearId: year?.Academic_Year_ID || '', startDate: bounds.start, endDate: bounds.end });
    setMode('assign');
  }
  function openReplace(item: ManagerAssignment) {
    setSelected(item);
    setError('');
    setNotice('');
    const year = workspace.academicYears.find((value) => value.Academic_Year_ID === item.Academic_Year_ID);
    const bounds = periodBounds(workspace.academicYears, workspace.academicTerms, item.Academic_Year_ID, item.Term_ID || '');
    const nextStart = item.End_Date ? new Date(new Date(item.End_Date + 'T00:00:00Z').getTime() + 86400000).toISOString().slice(0, 10) : bounds.start;
    setForm({
      staffId: item.Staff_ID, classId: item.Class_ID, academicYearId: item.Academic_Year_ID,
      termId: item.Term_ID || '', startDate: nextStart, endDate: bounds.end,
      previousEndDate: item.End_Date || '', reason: ''
    });
    setMode('replace');
    if (!year) setError('The original academic year is no longer available. Review the assignment before replacing it.');
  }
  function openEnd(item: ManagerAssignment) {
    setSelected(item);
    setError('');
    setNotice('');
    setForm({ ...emptyForm, endDate: item.Start_Date > today() ? item.Start_Date : today(), reason: '' });
    setMode('end');
  }
  function openTransition(item: ManagerAssignment, transition: 'suspend' | 'resume') {
    setSelected(item);
    setError('');
    setNotice('');
    setForm({ ...emptyForm, reason: '' });
    setMode(transition);
  }
  function closeForm() {
    if (saving) return;
    setMode(null); setSelected(null); setError('');
  }
  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }
  function changeYear(yearId: string) {
    const bounds = periodBounds(workspace.academicYears, workspace.academicTerms, yearId, '');
    setForm((current) => ({ ...current, academicYearId: yearId, termId: '', startDate: bounds.start, endDate: bounds.end }));
  }
  function changeTerm(termId: string) {
    const bounds = periodBounds(workspace.academicYears, workspace.academicTerms, form.academicYearId, termId);
    setForm((current) => ({ ...current, termId, startDate: bounds.start, endDate: bounds.end }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!mode) return;
    setSaving(true); setError(''); setNotice('');
    try {
      if (mode === 'assign') {
        await schoolApi('/api/school-admin/class-management-assign', 'POST', {
          staffId: form.staffId, classId: form.classId, academicYearId: form.academicYearId,
          termId: form.termId, startDate: form.startDate, endDate: form.endDate
        });
      } else if (mode === 'replace' && selected) {
        await schoolApi('/api/school-admin/class-management-replace', 'PATCH', {
          assignmentId: selected.Management_Assignment_ID,
          staffId: form.staffId, classId: form.classId, academicYearId: form.academicYearId,
          termId: form.termId, startDate: form.startDate, newEndDate: form.previousEndDate,
          endDate: form.endDate, reason: form.reason
        });
      } else if (mode === 'end' && selected) {
        await schoolApi('/api/school-admin/class-management-end', 'PATCH', {
          assignmentId: selected.Management_Assignment_ID, endDate: form.endDate, reason: form.reason
        });
      } else if ((mode === 'suspend' || mode === 'resume') && selected) {
        await schoolApi('/api/school-admin/class-management-' + mode, 'PATCH', {
          assignmentId: selected.Management_Assignment_ID, reason: form.reason
        });
      }
      const refreshed = await load(false);
      if (!refreshed) throw new Error('The action was sent, but the updated assignment could not be verified. Refresh and inspect the register before retrying.');
      setNotice(mode === 'assign' ? 'Class Manager responsibility assigned and verified.' : mode === 'replace' ? 'Previous responsibility ended and replacement assignment verified.' : mode === 'end' ? 'Class Manager responsibility ended and verified.' : mode === 'suspend' ? 'Class Manager responsibility suspended and verified.' : 'Class Manager responsibility resumed and verified.');
      setMode(null); setSelected(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The Class Manager operation could not be completed.');
    } finally {
      setSaving(false);
    }
  }

  const availableTerms = workspace.academicTerms.filter((item) => item.Academic_Year_ID === form.academicYearId);
  return (
    <section className="school-panel attendance-section class-manager-control">
      <div className="school-panel-heading">
        <div><h2>Class Manager responsibility control</h2><p>Assign, replace and end class attendance responsibility. Each record is linked to a permanent Staff ID and the existing Class Management assignment ledger.</p></div>
        <span className="attendance-connection-state">{loading ? 'Loading assignments' : 'Connected to Staff Management'}</span>
      </div>
      <div className="attendance-manager-explainer">
        <div><strong>Management assigns</strong><p>Select an active teaching staff member, class, academic period and effective dates.</p></div>
        <div><strong>Staff login receives the duty</strong><p>Only the authenticated staff member with an effective assignment will receive the class register when staff attendance access is implemented.</p></div>
        <div><strong>Management retains control</strong><p>Replacement preserves the previous assignment, reason and audit history. Ending a responsibility revokes access from its effective end date.</p></div>
      </div>
      <div className="class-manager-summary">
        <article><span>Effective now</span><strong>{activeCount}</strong></article>
        <article><span>Scheduled</span><strong>{scheduledCount}</strong></article>
        <article><span>Suspended</span><strong>{suspendedCount}</strong></article>
      </div>
      {error && <div className="attendance-feedback attendance-feedback--error" role="alert">{error}</div>}
      {notice && <div className="attendance-feedback attendance-feedback--success" role="status">{notice}</div>}
      <div className="attendance-manager-toolbar">
        <div><strong>Class Manager assignments</strong><small>One effective manager per class at a time. Non-overlapping future responsibilities may be scheduled.</small></div>
        <button type="button" className="button button--primary button--small" onClick={openAssign} disabled={loading || !eligibleStaff.length || !workspace.classes.length || !workspace.academicYears.length}>Assign Class Manager</button>
      </div>
      {loading ? <div className="attendance-calendar-empty"><strong>Loading Class Manager records…</strong></div> : (
        <div className="attendance-table-wrap">
          <table className="attendance-table">
            <thead><tr>{['Staff ID', 'Assigned staff member', 'Class', 'Academic year / term', 'Effective dates', 'Status', 'Management action'].map((label) => <th key={label}>{label}</th>)}</tr></thead>
            <tbody>
              {activeAssignments.length ? activeAssignments.map((item) => {
                const effectiveState = assignmentState(item);
                // Keep the register's assignment label ACTIVE for every active ledger record.
                // Effective-date checks remain unchanged and continue to govern staff access.
                const displayState = String(item.Assignment_Status).toUpperCase() === 'ACTIVE' ? 'ACTIVE' : effectiveState;
                const canChange = ['ACTIVE', 'SCHEDULED', 'SUSPENDED'].includes(effectiveState);
                return <tr key={item.Management_Assignment_ID}>
                  <td>{item.Staff_ID}</td>
                  <td>{item.Staff_Name || 'Staff record unavailable'}</td>
                  <td>{item.Class_Name || item.Class_ID}</td>
                  <td>{item.Academic_Year_Name || item.Academic_Year_ID} / {item.Term_Name || (item.Term_ID ? item.Term_ID : 'All Terms')}</td>
                  <td>{item.Start_Date || '—'} to {item.End_Date || '—'}</td>
                  <td><span className={'class-manager-status class-manager-status--' + displayState.toLowerCase()}>{displayState}</span></td>
                  <td><div className="class-manager-actions">
                    {canChange && <button type="button" className="button class-manager-action class-manager-action--replace" onClick={() => openReplace(item)}>Replace</button>}
                    {effectiveState === 'ACTIVE' && <button type="button" className="button class-manager-action class-manager-action--suspend" onClick={() => openTransition(item, 'suspend')}>Suspend</button>}
                    {canChange && <button type="button" className="button class-manager-action class-manager-action--end" onClick={() => openEnd(item)}>End</button>}
                    {effectiveState === 'SUSPENDED' && <button type="button" className="button class-manager-action class-manager-action--resume" onClick={() => openTransition(item, 'resume')}>Resume</button>}
                    {!canChange && <span>History only</span>}
                  </div></td>
                </tr>;
              }) : <tr><td colSpan={7}><div className="attendance-empty"><strong>No Class Manager assignments yet</strong><p>Use Assign Class Manager to delegate the first class register responsibility.</p></div></td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {mode && (
        <form className="class-manager-form" onSubmit={submit}>
          <div className="school-panel-heading"><div><h3>{mode === 'assign' ? 'Assign Class Manager' : mode === 'replace' ? 'Replace Class Manager' : mode === 'end' ? 'End Class Manager responsibility' : mode === 'suspend' ? 'Suspend Class Manager responsibility' : 'Resume Class Manager responsibility'}</h3><p>{mode === 'replace' ? 'The previous record is retained and closed; a new linked assignment is created.' : mode === 'end' ? 'Ending a responsibility preserves the historical assignment and records the reason.' : mode === 'suspend' ? 'Pause only this class responsibility. The staff member’s other assignments remain unchanged.' : mode === 'resume' ? 'Restore this responsibility only after the backend confirms there is no overlapping manager.' : 'Create a new responsibility in the existing assignment ledger.'}</p></div><button type="button" className="button button--outline button--small" onClick={closeForm} disabled={saving}>Cancel</button></div>
          {mode === 'suspend' || mode === 'resume' ? (
            <label>Reason for {mode === 'suspend' ? 'suspension' : 'resumption'}<input required maxLength={300} value={form.reason} onChange={(event) => update('reason', event.target.value)} placeholder={mode === 'suspend' ? 'Explain why this responsibility is being paused' : 'Explain why this responsibility is being restored'} /></label>
          ) : mode === 'end' ? (
            <>
              <label>Effective end date<input type="date" required value={form.endDate} min={selected?.Start_Date || undefined} onChange={(event) => update('endDate', event.target.value)} /></label>
              <label>Reason for ending<input required maxLength={300} value={form.reason} onChange={(event) => update('reason', event.target.value)} placeholder="Explain why this responsibility is ending" /></label>
            </>
          ) : (
            <>
              {mode === 'replace' && <div className="class-manager-form-note">Previous assignment: {selected?.Staff_Name || selected?.Staff_ID} · {selected?.Class_Name || selected?.Class_ID}. The previous responsibility end date must be before the replacement start date.</div>}
              <label>Teaching staff member<select required value={form.staffId} onChange={(event) => update('staffId', event.target.value)}><option value="">Select active teaching staff</option>{eligibleStaff.map((item) => <option key={item.Staff_ID} value={item.Staff_ID}>{item.Full_Name} ({item.Staff_ID})</option>)}</select></label>
              <label>Class<select required value={form.classId} onChange={(event) => update('classId', event.target.value)}><option value="">Select class</option>{workspace.classes.map((item) => <option key={item.Class_ID} value={item.Class_ID}>{item.Class_Name}</option>)}</select></label>
              <label>Academic year<select required value={form.academicYearId} onChange={(event) => changeYear(event.target.value)}><option value="">Select academic year</option>{workspace.academicYears.map((item) => <option key={item.Academic_Year_ID} value={item.Academic_Year_ID}>{item.Academic_Year_Name}</option>)}</select></label>
              <label>Term scope<select value={form.termId} onChange={(event) => changeTerm(event.target.value)}><option value="">All Terms</option>{availableTerms.map((item) => <option key={item.Term_ID} value={item.Term_ID}>{item.Term_Name}</option>)}</select></label>
              {mode === 'replace' && <label>Previous responsibility ends<input type="date" required value={form.previousEndDate} min={selected?.Start_Date || undefined} onChange={(event) => update('previousEndDate', event.target.value)} /></label>}
              <label>{mode === 'replace' ? 'Replacement starts' : 'Responsibility starts'}<input type="date" required value={form.startDate} onChange={(event) => update('startDate', event.target.value)} /></label>
              <label>Responsibility ends<input type="date" required value={form.endDate} min={form.startDate || undefined} onChange={(event) => update('endDate', event.target.value)} /></label>
              {mode === 'replace' && <label>Reason for replacement<input required maxLength={300} value={form.reason} onChange={(event) => update('reason', event.target.value)} placeholder="Explain why the manager is being replaced" /></label>}
            </>
          )}
          {error && <div className="attendance-feedback attendance-feedback--error" role="alert">{error}</div>}
          <div className="class-manager-form-actions"><button type="submit" className="button button--primary button--small" disabled={saving}>{saving ? 'Saving…' : mode === 'assign' ? 'Save assignment' : mode === 'replace' ? 'Confirm replacement' : mode === 'end' ? 'End responsibility' : mode === 'suspend' ? 'Confirm suspension' : 'Confirm resumption'}</button></div>
        </form>
      )}
      <div className="attendance-manager-audit"><strong>Audit and access rules</strong><p>Assignment creation, replacement, ending, suspension and resumption are recorded with the authenticated administrator, reason and timestamp. Suspension applies only to the selected Class Manager responsibility; resumption rechecks overlap conflicts. Backend validation enforces active teaching staff, school-owned classes and academic periods, non-overlapping responsibilities and effective dates. A future assignment is visible to management but cannot grant access before its start date.</p></div>
    </section>
  );
}
