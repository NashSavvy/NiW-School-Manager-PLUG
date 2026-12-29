import { useEffect, useState } from 'react';
import Brand from '../components/Brand';

type Assignment = {
  assignmentId: string; classId: string; className: string;
  academicYearId: string; academicYearName: string;
  termId: string; termName: string; startDate: string; endDate: string;
};
type AttendanceContext = {
  staffId: string; staffName: string; schoolName: string; schoolCode: string;
  asOfDate: string; accessStatus: string;
  effectiveClassAssignments: Assignment[]; upcomingClassAssignments: Assignment[];
};
function dateLabel(value: string) {
  if (!value) return 'Not specified';
  const date = new Date(value + 'T00:00:00');
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'});
}
export default function StaffAttendanceWorkspace() {
  const [context,setContext]=useState<AttendanceContext|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(true);
  useEffect(()=>{
    let active=true;
    fetch('/api/school-staff/attendance-context',{credentials:'same-origin',cache:'no-store'})
      .then(async response=>{
        const payload=await response.json().catch(()=>({}));
        if(!response.ok||payload.ok!==true||!payload.data)throw new Error(payload.message||'Attendance access could not be verified.');
        if(active)setContext(payload.data as AttendanceContext);
      })
      .catch(cause=>{if(active)setError(cause instanceof Error?cause.message:'Unable to load your attendance access.');})
      .finally(()=>{if(active)setBusy(false);});
    return ()=>{active=false;};
  },[]);
  async function logout() {
    const csrf=document.cookie.split('; ').find(value=>value.startsWith('niw_staff_csrf='));
    const token=csrf?decodeURIComponent(csrf.slice('niw_staff_csrf='.length)):'';
    const response=await fetch('/api/school-staff/logout',{method:'POST',credentials:'same-origin',headers:{'x-niw-csrf-token':token}});
    if(response.ok)window.location.assign('/staff/login');
  }
  return <main className="staff-attendance-page">
    <header className="staff-attendance-header"><Brand/><div className="staff-attendance-header-actions"><a href="/staff">My workspace</a><button type="button" className="button button--outline" onClick={logout}>Sign out</button></div></header>
    <section className="staff-attendance-shell">
      <div className="staff-attendance-kicker">STAFF WORKSPACE / LEARNER ATTENDANCE</div>
      <div className="staff-attendance-title-row"><div><h1>Class attendance</h1><p>Only classes assigned to you as an effective Class Manager are shown here.</p></div><span className="staff-attendance-date">{context?dateLabel(context.asOfDate):'Verifying access'}</span></div>
      {busy?<div className="staff-attendance-state" role="status">Verifying your identity and class responsibilities…</div>:
       error?<div className="staff-attendance-state is-error" role="alert"><strong>Attendance access unavailable</strong><p>{error}</p><a href="/staff">Return to staff workspace</a></div>:
       context?<>
        <section className="staff-attendance-profile"><div><span>STAFF ID</span><strong>{context.staffId}</strong></div><div><span>SCHOOL</span><strong>{context.schoolName}</strong><small>{context.schoolCode}</small></div><div><span>ACCESS</span><strong>{context.effectiveClassAssignments.length?'Active class responsibility':'No current class responsibility'}</strong></div></section>
        <div className="staff-attendance-section-heading"><div><h2>Your assigned classes</h2><p>These assignments are effective today and authorise the class attendance workspace.</p></div><span>{context.effectiveClassAssignments.length} active</span></div>
        {context.effectiveClassAssignments.length?
          <div className="staff-attendance-grid">{context.effectiveClassAssignments.map(item=><article className="staff-attendance-class-card" key={item.assignmentId}>
            <div className="staff-attendance-card-top"><span>CLASS MANAGER</span><span className="staff-attendance-active-dot">ACTIVE</span></div>
            <h3>{item.className}</h3><p>{item.academicYearName} · {item.termName}</p>
            <div className="staff-attendance-dates"><span>Effective from</span><strong>{dateLabel(item.startDate)}</strong><span>Assignment ends</span><strong>{dateLabel(item.endDate)}</strong></div>
            <div className="staff-attendance-register-note"><strong>Daily register is the next attendance stage</strong><small>Your access is verified. Learner marking will be enabled after the register and submission workflow is implemented.</small></div>
          </article>)}</div>:
          <div className="staff-attendance-empty"><div className="staff-attendance-empty-icon">✓</div><h3>No active Class Manager assignment</h3><p>{context.upcomingClassAssignments.length?'Your future assignment is recorded but does not grant attendance access before its effective date.':'Ask your school administrator to assign you as Class Manager for the relevant class and academic period.'}</p></div>}
        {context.upcomingClassAssignments.length>0&&<section className="staff-attendance-upcoming"><h2>Upcoming responsibilities</h2><p>These are visible for planning only. They do not grant attendance access yet.</p>{context.upcomingClassAssignments.map(item=><div key={item.assignmentId}><strong>{item.className}</strong><span>{item.academicYearName} · {item.termName}</span><span>Starts {dateLabel(item.startDate)}</span></div>)}</section>}
       </>:null}
    </section>
    <footer className="staff-attendance-footer">NiW School Manager PLUG · Secure school attendance workspace</footer>
  </main>;
}
