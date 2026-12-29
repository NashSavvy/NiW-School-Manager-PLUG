import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Brand from '../components/Brand';

type InviteInfo = { valid: boolean; email: string; staffId: string; expiresAt: string };
type ApiPayload = { ok?: boolean; data?: InviteInfo; message?: string };

export default function ActivateSchoolStaff() {
  const token = useMemo(() => new URLSearchParams(window.location.search).get('token') || '', []);
  const [invite,setInvite] = useState<InviteInfo|null>(null);
  const [password,setPassword] = useState('');
  const [confirm,setConfirm] = useState('');
  const [busy,setBusy] = useState(true);
  const [submitting,setSubmitting] = useState(false);
  const [error,setError] = useState('');
  const [complete,setComplete] = useState(false);

  useEffect(() => {
    let active=true;
    if(!token){setError('This invitation link is invalid or incomplete.');setBusy(false);return;}
    fetch('/api/school-staff/inspect',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({token}),cache:'no-store'})
      .then(async response => {
        const payload=await response.json() as ApiPayload;
        if(!response.ok||payload.ok!==true||!payload.data?.valid)throw new Error(payload.message||'This invitation link is invalid or has expired.');
        if(active)setInvite(payload.data);
      })
      .catch(cause=>{if(active)setError(cause instanceof Error?cause.message:'Unable to verify this invitation.');})
      .finally(()=>{if(active)setBusy(false);});
    return ()=>{active=false;};
  },[token]);

  async function activate(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();setError('');
    if(password.length<12){setError('Choose a password containing at least 12 characters.');return;}
    if(password!==confirm){setError('The passwords do not match.');return;}
    setSubmitting(true);
    try {
      const response=await fetch('/api/school-staff/activate',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,password}),cache:'no-store'});
      const payload=await response.json() as ApiPayload;
      if(!response.ok||payload.ok!==true)throw new Error(payload.message||'Staff account activation could not be completed.');
      setComplete(true);setPassword('');setConfirm('');
      window.history.replaceState({},'',window.location.pathname);
    } catch(cause) {
      setError(cause instanceof Error?cause.message:'Staff account activation could not be completed.');
    } finally {setSubmitting(false);}
  }

  return (
    <main className="entry-page entry-page--login">
      <header className="entry-header"><Brand /><a href="/">← Back to home</a></header>
      <section className="entry-card entry-card--narrow" aria-labelledby="staff-activation-title">
        <div className="entry-step-label">STAFF PORTAL</div>
        {busy ? <p role="status">Verifying your invitation…</p> : complete ? (
          <div className="form-notice form-notice--success">
            <h1 id="staff-activation-title">Staff account activated</h1>
            <p>Your staff account is active. Sign in using your School Code, email address and the password you created.</p>
            <a className="button button--primary" href="/staff/login">Continue to staff sign in</a>
          </div>
        ) : error && !invite ? (
          <div className="form-notice form-notice--error"><h1 id="staff-activation-title">Invitation unavailable</h1><p>{error}</p><a href="/" className="button button--outline">Return to NiW</a></div>
        ) : invite ? (
          <>
            <h1 id="staff-activation-title">Activate your staff account</h1>
            <p className="entry-intro">This invitation is for <strong>{invite.email}</strong> and staff record <strong>{invite.staffId}</strong>. Create a secure password.</p>
            {error && <div className="form-notice form-notice--error" role="alert">{error}</div>}
            <form onSubmit={activate}>
              <div className="field-preview"><label htmlFor="staff-new-password">Create password</label><input id="staff-new-password" type="password" autoComplete="new-password" minLength={12} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)} required /><small>Use at least 12 characters.</small></div>
              <div className="field-preview"><label htmlFor="staff-confirm-password">Confirm password</label><input id="staff-confirm-password" type="password" autoComplete="new-password" minLength={12} maxLength={128} value={confirm} onChange={e=>setConfirm(e.target.value)} required /></div>
              <button className="button button--primary button--full" type="submit" disabled={submitting}>{submitting?'Activating account…':'Activate staff account'}</button>
            </form>
          </>
        ) : null}
      </section>
      <footer className="entry-footer">NiW School Manager PLUG · Secure staff access</footer>
    </main>
  );
}
