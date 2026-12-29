import { useState, type FormEvent } from 'react';
import Brand from '../components/Brand';
import { signInSchoolAdministrator } from '../services/firebase-client';

export default function Login() {
  const [schoolCode,setSchoolCode]=useState('');
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy(true);setError('');
    try{
      await signInSchoolAdministrator(email,password,schoolCode);
      window.location.assign('/school');
    }catch(cause){setError(cause instanceof Error?cause.message:'Unable to sign in. Check your details and try again.');}
    finally{setBusy(false);}
  }

  return (
    <main className="entry-page entry-page--login">
      <header className="entry-header"><Brand /><a href="/">← Back to home</a></header>
      <section className="entry-card entry-card--narrow">
        <div className="entry-icon">⌂</div>
        <div className="entry-step-label">SCHOOL PORTAL</div>
        <h1>Welcome back</h1>
        <p className="entry-intro">Sign in with the School Code provided in your NiW onboarding email and your administrator account credentials.</p>
        {error&&<div className="form-notice form-notice--error" role="alert">{error}</div>}
        <form className="auth-form" onSubmit={submit}>
          <div className="field-preview"><label htmlFor="school-code">School Code</label><input id="school-code" autoComplete="organization" placeholder="NIW-000001" value={schoolCode} onChange={e=>setSchoolCode(e.target.value.toUpperCase())} required /></div>
          <div className="field-preview"><label htmlFor="school-email">Email address</label><input id="school-email" type="email" autoComplete="username" placeholder="administrator@school.com" value={email} onChange={e=>setEmail(e.target.value)} required /></div>
          <div className="field-preview"><label htmlFor="school-password">Password</label><input id="school-password" type="password" autoComplete="current-password" placeholder="Your password" value={password} onChange={e=>setPassword(e.target.value)} required /></div>
          <button className="button button--primary button--full" type="submit" disabled={busy}>{busy?'Signing in…':'Sign in to school workspace'}</button>
        </form>
        <p className="entry-intro">School access is verified against your active school membership. Contact NiW if your invitation has expired or your School Code is unavailable.</p>
        <p className="entry-intro">Are you a staff member? <a href="/staff/login">Sign in to the staff portal</a>.</p>
      </section>
      <footer className="entry-footer">NiW School Manager PLUG · Your school, your private workspace</footer>
    </main>
  );
}
