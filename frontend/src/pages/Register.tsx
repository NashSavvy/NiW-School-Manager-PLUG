import Brand from '../components/Brand';

export default function Register() {
  return (
    <main className="entry-page">
      <header className="entry-header"><Brand /><a href="/">← Back to home</a></header>
      <section className="entry-card">
        <div className="entry-step-label">SCHOOL ONBOARDING · APPLICATION</div>
        <h1>Register your school</h1>
        <p className="entry-intro">Submit your school's profile for review by NiW. An application does not create an active school account; workspace provisioning begins after approval.</p>
        <div className="notice-panel"><span>i</span><p><b>Registration is being prepared.</b><br />The full application form, GhanaPostGPS address resolution and manual map-pin selection will be connected in the next implementation stage.</p></div>
        <div className="entry-progress"><span className="progress-active" /><span /><span /><span /></div>
        <div className="entry-actions"><a className="button button--outline" href="/">Return to website</a><a className="button button--primary" href="/login">Already registered? School login</a></div>
      </section>
      <footer className="entry-footer">NiW School Manager PLUG · Innovating Intelligence</footer>
    </main>
  );
}