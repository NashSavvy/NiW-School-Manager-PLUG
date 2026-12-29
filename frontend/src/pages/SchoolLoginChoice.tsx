import { useState } from 'react';
import Brand from '../components/Brand';

type PortalChoice = 'administrator' | 'staff';

export default function SchoolLoginChoice() {
  const [choice,setChoice]=useState<PortalChoice>('administrator');

  function continueToSignIn() {
    window.location.assign(choice === 'administrator' ? '/login/administrator' : '/staff/login');
  }

  return (
    <main className="entry-page entry-page--login school-login-page">
      <header className="entry-header"><Brand /><a href="/">← Back to home</a></header>
      <section className="entry-card school-login-card">
        <div className="entry-icon">⌂</div>
        <div className="entry-step-label">SCHOOL PORTAL</div>
        <h1>Welcome to your school portal</h1>
        <p className="entry-intro">Choose the account type you use to access your school's NiW workspace.</p>

        <div className="school-login-options" role="radiogroup" aria-label="Choose your sign-in type">
          <button type="button" role="radio" aria-checked={choice === 'administrator'} className={`school-login-option ${choice === 'administrator' ? 'is-selected' : ''}`} onClick={() => setChoice('administrator')}>
            <span className="school-login-option-icon" aria-hidden="true">⌂</span>
            <span className="school-login-option-copy"><strong>Administrator</strong><small>Manage school operations, academic setup, staff and school records.</small></span>
            <span className="school-login-option-check" aria-hidden="true">{choice === 'administrator' ? '✓' : ''}</span>
          </button>
          <button type="button" role="radio" aria-checked={choice === 'staff'} className={`school-login-option ${choice === 'staff' ? 'is-selected' : ''}`} onClick={() => setChoice('staff')}>
            <span className="school-login-option-icon school-login-option-icon--staff" aria-hidden="true">✦</span>
            <span className="school-login-option-copy"><strong>Staff</strong><small>Access the classes, subjects and school duties assigned to you.</small></span>
            <span className="school-login-option-check" aria-hidden="true">{choice === 'staff' ? '✓' : ''}</span>
          </button>
        </div>

        <button className="button button--primary button--full school-login-continue" type="button" onClick={continueToSignIn}>Continue to Sign in <span aria-hidden="true">→</span></button>
        <p className="school-login-help">Your access is verified against your school membership and assigned permissions.</p>
      </section>
      <footer className="entry-footer">NiW School Manager PLUG · Your school, your private workspace</footer>
    </main>
  );
}
