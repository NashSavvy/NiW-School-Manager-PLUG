import { useEffect, useState, type FormEvent } from 'react';
import Brand from '../components/Brand';
import { useCentralAuth } from '../context/CentralAuthContext';
import { authConfigurationReady, sendCentralPasswordReset, signInCentralAdministrator } from '../services/firebase-client';

export default function CentralLogin() {
  const { user, loading } = useCentralAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [resetMode, setResetMode] = useState(false);

  useEffect(() => {
    if (!loading && user) window.location.assign('/control-centre');
  }, [loading, user]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setMessage('');
    if (!email.trim()) { setError('Enter your administrator email address.'); return; }
    if (!resetMode && !password) { setError('Enter your password.'); return; }
    setBusy(true);
    try {
      if (resetMode) {
        await sendCentralPasswordReset(email);
        setMessage('If an account exists for that email, a password reset message has been sent.');
      } else {
        await signInCentralAdministrator(email, password);
        window.location.assign('/control-centre');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to complete the request.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="entry-page central-login-page">
      <header className="entry-header"><Brand /><a href="/">← Return to public website</a></header>
      <section className="entry-card entry-card--narrow central-login-card">
        <div className="central-login-emblem">NiW</div>
        <div className="entry-step-label">RESTRICTED PLATFORM ACCESS</div>
        <h1>{resetMode ? 'Reset your password' : 'Central administrator sign in'}</h1>
        <p className="entry-intro">This area is reserved for authorised NiW central administrators. School accounts cannot access the Control Centre.</p>
        {!authConfigurationReady() && <div className="form-notice">Firebase Authentication has not yet been configured. The login interface is ready, but sign-in will remain disabled until Vercel and Firebase settings are added.</div>}
        <form onSubmit={handleSubmit}>
          <div className="field-preview"><label htmlFor="centralEmail">Administrator email</label><input id="centralEmail" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@niw.example" required /></div>
          {!resetMode && <div className="field-preview"><label htmlFor="centralPassword">Password</label><input id="centralPassword" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" required /></div>}
          {error && <div className="form-notice form-notice--error" role="alert">{error}</div>}
          {message && <div className="form-notice form-notice--success" role="status">{message}</div>}
          <button className="button button--primary button--full central-login-submit" type="submit" disabled={busy || loading || !authConfigurationReady()}>{busy ? 'Please wait…' : resetMode ? 'Send password reset email' : 'Sign in securely'}</button>
        </form>
        <div className="central-login-links">
          <button type="button" onClick={() => { setResetMode((value) => !value); setError(''); setMessage(''); }}>{resetMode ? 'Return to sign in' : 'Forgot your password?'}</button>
          <span>Central accounts are created by NiW. There is no public administrator sign-up.</span>
        </div>
      </section>
      <footer className="entry-footer">NiW School Manager PLUG · Central administration</footer>
    </main>
  );
}
