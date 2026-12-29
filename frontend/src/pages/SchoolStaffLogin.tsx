import { useState, type FormEvent } from 'react';
import Brand from '../components/Brand';
import { signInSchoolStaff } from '../services/firebase-client';

export default function SchoolStaffLogin() {
  const [schoolCode,setSchoolCode]=useState('');
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();setBusy(true);setError('');
    try {
      await signInSchoolStaff(email,password,schoolCode);
      window.location.assign('/staff');
    } catch(cause) {
      setError(cause instanceof Error?cause.message:'Unable to sign in. Check your details and try again.');
    } finally {setBusy(false);}
  }

  return (
    <main className="entry-page entry-page--login">
      <header className="entry-header"><Brand /><a href="/">← Back to home</a></header>
      <section className="entry-card entry-card--narrow">
        <div className="entry-icon">✦</div>
        <div className="entry-step-label">STAFF PORTAL</div>
        <h1>Staff sign in</h1>
        <p className="entry-intro">Use the School Code provided by your school administrator and the credentials you created when activating your staff account.</p>
        {error&&<div className="form-notice form-notice--error" role="alert">{error}</div>}
        <form className="auth-form" onSubmit={submit}>
          <div className="field-preview"><label htmlFor="staff-school-code">School Code</label><input id="staff-school-code" autoComplete="organization" placeholder="NIW-000001" value={schoolCode} onChange={e=>setSchoolCode(e.target.value.toUpperCase())} required /></div>
          <div className="field-preview"><label htmlFor="staff-email">Email address</label><input id="staff-email" type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} required /></div>
          <div className="field-preview"><label htmlFor="staff-password">Password</label><input id="staff-password" type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required /></div>
          <button className="button button--primary button--full" type="submit" disabled={busy}>{busy?'Signing in…':'Sign in to staff portal'}</button>
        </form>
        <p className="entry-intro">Staff access is checked against your active employment record and school membership. Contact your school administrator if your account is inactive.</p>
      </section>
      <footer className="entry-footer">NiW School Manager PLUG · Secure staff access</footer>
    </main>
  );
}
