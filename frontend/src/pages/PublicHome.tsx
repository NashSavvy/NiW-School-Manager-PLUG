import Brand from '../components/Brand';
import SiteHeader from '../components/SiteHeader';

const capabilities = [
  { icon: '01', title: 'Learner records', body: 'Keep learner profiles, class placement and school identity information organised in one school workspace.' },
  { icon: '02', title: 'Academic assessment', body: 'Support class and subject-based score entry, assessment records and terminal reporting.' },
  { icon: '03', title: 'School operations', body: 'Bring attendance, teacher assignments, fees and administrative controls into one environment.' },
];

export default function PublicHome() {
  return (
    <div className="public-site">
      <SiteHeader />
      <main>
        <section className="hero" id="platform">
          <div className="hero-glow hero-glow--one" />
          <div className="hero-glow hero-glow--two" />
          <div className="container hero-grid">
            <div className="hero-copy">
              <div className="eyebrow"><span className="eyebrow-dot" /> SCHOOL MANAGEMENT, CONNECTED</div>
              <h1>Bring your school operations <span>into one place.</span></h1>
              <p className="hero-lede">A connected school management and academic administration platform for basic schools — designed to make everyday school work clearer, more organised and easier to manage.</p>
              <div className="hero-actions">
                <a className="button button--primary button--large" href="/register">Register your school <span aria-hidden="true">→</span></a>
                <a className="button button--outline button--large" href="/login">School login</a>
              </div>
              <div className="hero-note"><span className="note-check">✓</span> Each approved school receives its own private workspace.</div>
            </div>
            <div className="hero-visual" aria-label="Illustration of a school management workspace">
              <div className="visual-orbit visual-orbit--outer" />
              <div className="visual-orbit visual-orbit--inner" />
              <div className="dashboard-card">
                <div className="dash-topline"><span className="dash-brand-dot" /> <span> SCHOOL WORKSPACE</span><span className="dash-status">PRIVATE</span></div>
                <div className="dash-welcome">A clearer view of your school.</div>
                <div className="dash-subtitle">A connected view of everyday school activity</div>
                <div className="dash-stats">
                  <div><span className="stat-label">LEARNERS</span><strong>Records</strong><small>Organised by class</small></div>
                  <div><span className="stat-label">ACADEMICS</span><strong>Progress</strong><small>Scores and reports</small></div>
                </div>
                <div className="dash-list-head"><span>School operations</span><span>Workspace modules</span></div>
                <div className="dash-list-row"><i className="mini-icon mini-icon--blue">L</i><span>Learner management</span><b>›</b></div>
                <div className="dash-list-row"><i className="mini-icon mini-icon--green">A</i><span>Attendance and fees</span><b>›</b></div>
                <div className="dash-list-row"><i className="mini-icon mini-icon--gold">R</i><span>Academic reports</span><b>›</b></div>
              </div>
              <div className="floating-chip floating-chip--top"><span className="chip-icon">⌖</span><span><b>School-specific</b><small>Private data space</small></span></div>
              <div className="floating-chip floating-chip--bottom"><span className="chip-icon chip-icon--green">✓</span><span><b>One connected platform</b><small>Built around your school</small></span></div>
            </div>
          </div>
          <div className="hero-bottom-line" />
        </section>

        <section className="trust-strip" id="schools">
          <div className="container trust-inner">
            <div><span className="trust-mark">✳</span><span><b>Designed for basic schools</b><small>Creche through Junior High School</small></span></div>
            <div><span className="trust-mark trust-mark--blue">▦</span><span><b>Dedicated school workspace</b><small>Your school's records stay separate</small></span></div>
            <div><span className="trust-mark trust-mark--gold">◎</span><span><b>Central approval</b><small>Schools are onboarded by NiW</small></span></div>
          </div>
        </section>

        <section className="section capabilities-section" id="capabilities">
          <div className="container">
            <div className="section-heading">
              <div className="eyebrow eyebrow--light">A MORE CONNECTED SCHOOL</div>
              <h2>One platform. The work your school does every day.</h2>
              <p>NiW School Manager PLUG brings essential school administration and academic activities together in a school-specific environment.</p>
            </div>
            <div className="capability-grid">
              {capabilities.map((item) => (
                <article className="capability-card" key={item.title}>
                  <div className="capability-number">{item.icon}</div>
                  <h3>{item.title}</h3>
                  <p>{item.body}</p>
                  <span className="card-arrow" aria-hidden="true">↗</span>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="onboarding-section">
          <div className="container onboarding-grid">
            <div>
              <div className="eyebrow eyebrow--light">GETTING STARTED</div>
              <h2>Start with your school. We take it from there.</h2>
              <p>Submit your school's details and location. NiW reviews the application and, once approved, provisions a dedicated workspace for your school.</p>
              <a className="button button--primary button--large" href="/register">Start school registration <span aria-hidden="true">→</span></a>
            </div>
            <div className="steps-card">
              <div className="step-row"><span>01</span><div><b>Submit your application</b><small>Provide your school profile and GhanaPostGPS location.</small></div></div>
              <div className="step-row"><span>02</span><div><b>NiW reviews the application</b><small>Your school's application is handled privately by NiW.</small></div></div>
              <div className="step-row"><span>03</span><div><b>Your workspace is provisioned</b><small>After approval, your school receives its own workspace.</small></div></div>
              <div className="step-row"><span>04</span><div><b>Activate your administrator account</b><small>Your primary administrator can then enter the school portal.</small></div></div>
            </div>
          </div>
        </section>
      </main>
      <footer className="site-footer">
        <div className="container footer-inner">
          <Brand inverse />
          <p>School management and academic administration by NiW.</p>
          <span>© {new Date().getFullYear()} NiW. All rights reserved.</span>
        </div>
      </footer>
    </div>
  );
}