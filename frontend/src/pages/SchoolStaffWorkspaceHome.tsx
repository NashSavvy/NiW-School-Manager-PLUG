import { useEffect, useState } from 'react';
import Brand from '../components/Brand';

type StaffSession = {
  email: string; schoolName: string; schoolCode: string; staffId: string;
  roles: string[]; userId: string;
};

function readCsrfCookie() {
  const entry=document.cookie.split('; ').find(value=>value.startsWith('niw_staff_csrf='));
  return entry?decodeURIComponent(entry.slice('niw_staff_csrf='.length)):'';
}

export default function SchoolStaffWorkspaceHome() {
  const [user,setUser]=useState<StaffSession|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(true);

  useEffect(()=>{
    let active=true;
    fetch('/api/school-staff/session',{credentials:'same-origin',cache:'no-store'})
      .then(async response=>{
        const payload=await response.json().catch(()=>({}));
        if(!response.ok||payload.ok!==true||!payload.user)throw new Error(payload.message||'Your staff session is not active.');
        if(active)setUser(payload.user as StaffSession);
      })
      .catch(cause=>{
        if(active){setError(cause instanceof Error?cause.message:'Unable to verify your staff session.');}
      })
      .finally(()=>{if(active)setBusy(false);});
    return ()=>{active=false;};
  },[]);

  async function logout() {
    try {
      const response=await fetch('/api/school-staff/logout',{method:'POST',credentials:'same-origin',
        headers:{'x-niw-csrf-token':readCsrfCookie()}});
      if(!response.ok)throw new Error('Sign out could not be completed. Please refresh and try again.');
      window.location.assign('/staff/login');
    } catch(cause) {setError(cause instanceof Error?cause.message:'Sign out could not be completed.');}
  }

  return (
    <main className="entry-page">
      <header className="entry-header"><Brand /><button className="button button--outline" type="button" onClick={logout}>Sign out</button></header>
      <section className="entry-card" aria-labelledby="staff-home-title">
        <div className="entry-step-label">STAFF PORTAL · VERIFIED SESSION</div>
        {busy?<p role="status">Verifying your staff access…</p>:error?
          <div className="form-notice form-notice--error" role="alert"><h1>Staff access unavailable</h1><p>{error}</p><a href="/staff/login">Return to staff sign in</a></div>:
          user?<>
            <h1 id="staff-home-title">Welcome to your staff workspace</h1>
            <p className="entry-intro">{user.schoolName} · {user.schoolCode}</p>
            <dl>
              <dt>Staff ID</dt><dd>{user.staffId}</dd>
              <dt>Account</dt><dd>{user.email}</dd>
              <dt>Verified role(s)</dt><dd>{user.roles.join(', ')}</dd>
            </dl>
            <div className="form-notice"><strong>Access verification complete.</strong><p>Your staff identity and school membership are verified. Staff modules will be displayed only when their server-side assignment checks are connected.</p></div>
          </>:null}
      </section>
      <footer className="entry-footer">NiW School Manager PLUG · Your school, your private workspace</footer>
    </main>
  );
}
