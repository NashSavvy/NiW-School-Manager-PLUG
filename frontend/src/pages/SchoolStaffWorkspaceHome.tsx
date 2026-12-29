import { useEffect, useState } from 'react';
import Brand from '../components/Brand';

type StaffSession = {
  email: string; schoolName: string; schoolCode: string; staffId: string;
  userId: string;
};
type AttendanceAssignment = {
  assignmentId: string; classId: string; className: string; educationLevel: string;
  academicYearName: string; termName: string; startDate: string; endDate: string;
  status: 'ACTIVE' | 'SCHEDULED'; canRecordAttendance: boolean;
};
type AttendanceContext = {
  staffId: string; schoolId: string; schoolCode: string; schoolName: string;
  asOfDate: string; assignments: AttendanceAssignment[];
  activeAssignments: AttendanceAssignment[]; scheduledAssignments: AttendanceAssignment[];
};

function readCsrfCookie() {
  const entry=document.cookie.split('; ').find(value=>value.startsWith('niw_staff_csrf='));
  return entry?decodeURIComponent(entry.slice('niw_staff_csrf='.length)):'';
}
function formatDate(value: string) {
  if(!value)return 'Not specified';
  const date=new Date(value+'T00:00:00Z');
  return Number.isNaN(date.getTime())?value:new Intl.DateTimeFormat('en-GH',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'}).format(date);
}

export default function SchoolStaffWorkspaceHome() {
  const [user,setUser]=useState<StaffSession|null>(null);
  const [scope,setScope]=useState<AttendanceContext|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(true);
  const [logoutBusy,setLogoutBusy]=useState(false);

  useEffect(()=>{
    let active=true;
    async function load() {
      try {
        const response=await fetch('/api/school-staff/session',{credentials:'same-origin',cache:'no-store'});
        const payload=await response.json().catch(()=>({}));
        if(!response.ok||payload.ok!==true||!payload.user)throw new Error(payload.message||'Your staff session is not active.');
        if(active)setUser(payload.user as StaffSession);
        const contextResponse=await fetch('/api/school-staff/attendance-context',{credentials:'same-origin',cache:'no-store'});
        const contextPayload=await contextResponse.json().catch(()=>({}));
        if(!contextResponse.ok||contextPayload.ok!==true||!contextPayload.data)throw new Error(contextPayload.message||'Your attendance responsibilities could not be verified.');
        if(active)setScope(contextPayload.data as AttendanceContext);
      } catch(cause) {
        if(active)setError(cause instanceof Error?cause.message:'Unable to verify your staff access.');
      } finally {if(active)setBusy(false);}
    }
    load();
    return ()=>{active=false;};
  },[]);

  async function logout() {
    setLogoutBusy(true);
    try {
      const response=await fetch('/api/school-staff/logout',{method:'POST',credentials:'same-origin',
        headers:{'x-niw-csrf-token':readCsrfCookie()}});
      if(!response.ok)throw new Error('Sign out could not be completed. Please refresh and try again.');
      window.location.assign('/staff/login');
    } catch(cause) {
      setError(cause instanceof Error?cause.message:'Sign out could not be completed.');
      setLogoutBusy(false);
    }
  }

  return (
    <main className="entry-page staff-workspace-page">
      <header className="entry-header"><Brand /><button className="button button--outline" type="button" onClick={logout} disabled={logoutBusy}>{logoutBusy?'Signing out…':'Sign out'}</button></header>
      <section className="entry-card staff-workspace-card" aria-labelledby="staff-home-title">
        <div className="entry-step-label">STAFF PORTAL · SECURE WORKSPACE</div>
        {busy?<div className="staff-workspace-loading" role="status"><span className="staff-workspace-spinner" />Verifying your staff identity and class responsibilities…</div>:error?
          <div className="form-notice form-notice--error" role="alert"><h1>Staff access unavailable</h1><p>{error}</p><a href="/staff/login">Return to staff sign in</a></div>:
          user&&scope?<>
            <div className="staff-workspace-welcome">
              <div><h1 id="staff-home-title">Welcome, {user.email}</h1><p>{scope.schoolName} <span>·</span> {scope.schoolCode}</p></div>
              <div className="staff-identity-chip"><span>STAFF ID</span><strong>{scope.staffId}</strong></div>
            </div>
            <div className="staff-workspace-section-heading"><div><span className="school-eyebrow">YOUR OPERATIONAL SCOPE</span><h2>Class attendance responsibilities</h2><p>Only classes assigned to your Staff ID are shown here. Access is checked again by the server whenever this workspace is loaded.</p></div></div>
            <div className="staff-attendance-summary">
              <div><span>Effective assignments</span><strong>{scope.activeAssignments.length}</strong></div>
              <div><span>Future assignments</span><strong>{scope.scheduledAssignments.length}</strong></div>
              <div><span>Access checked</span><strong>{formatDate(scope.asOfDate)}</strong></div>
            </div>
            {scope.assignments.length===0?
              <div className="staff-workspace-empty"><span aria-hidden="true">◎</span><h3>No effective Class Manager assignment</h3><p>Your staff account is active, but no current Class Manager responsibility has been assigned to it. Contact your school administrator if you believe this is incorrect.</p></div>:
              <div className="staff-attendance-class-list">
                {scope.assignments.map(item=><article className="staff-attendance-class" key={item.assignmentId}>
                  <div className="staff-attendance-class-main"><span className="staff-class-level">{item.educationLevel||'CLASS'}</span><h3>{item.className}</h3><p>{item.academicYearName} <span>·</span> {item.termName}</p><small>{formatDate(item.startDate)} – {formatDate(item.endDate)}</small></div>
                  <div className="staff-attendance-class-access"><span className={item.canRecordAttendance?'staff-access-status is-active':'staff-access-status is-scheduled'}>{item.status}</span>
                    {item.canRecordAttendance?<span className="staff-access-note">Attendance access verified</span>:<span className="staff-access-note">Access begins {formatDate(item.startDate)}</span>}
                  </div>
                </article>)}
              </div>}
            <div className="staff-workspace-next-step"><strong>Attendance workflow</strong><p>Your identity and Class Manager scope are now connected. The daily learner register will be opened only for the active classes above; future assignments remain visible but cannot be used early.</p><span>Next: daily learner register and submission workflow</span></div>
          </>:null}
      </section>
      <footer className="entry-footer">NiW School Manager PLUG · Your school, your private workspace</footer>
    </main>
  );
}
