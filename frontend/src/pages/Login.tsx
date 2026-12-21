import Brand from '../components/Brand';

export default function Login() {
  return (
    <main className="entry-page entry-page--login">
      <header className="entry-header"><Brand /><a href="/">← Back to home</a></header>
      <section className="entry-card entry-card--narrow">
        <div className="entry-icon">⌂</div>
        <div className="entry-step-label">SCHOOL PORTAL</div>
        <h1>Welcome back</h1>
        <p className="entry-intro">Use your school's unique School Code and your personal account credentials to access your school workspace.</p>
        <div className="field-preview"><label htmlFor="school-code">School Code</label><input id="school-code" placeholder="NIW-000001" disabled /></div>
        <div className="field-preview"><label htmlFor="user-id">Username or email</label><input id="user-id" placeholder="Your account username or email" disabled /></div>
        <div className="field-preview"><label htmlFor="password">Password</label><input id="password" type="password" placeholder="Your password" disabled /></div>
        <div className="notice-panel"><span>i</span><p><b>Authentication is not connected yet.</b><br />School login will be enabled after central identity and account activation services are implemented.</p></div>
        <a className="button button--primary button--full" href="/">Return to website</a>
      </section>
      <footer className="entry-footer">NiW School Manager PLUG · Your school, your private workspace</footer>
    </main>
  );
}