import Brand from '../components/Brand';

const modules = [
  ['01', 'Overview dashboard', 'Platform-wide operational overview'],
  ['02', 'School applications', 'Private application review and decisions'],
  ['03', 'School directory', 'Approved school accounts and profiles'],
  ['04', 'Workspace provisioning', 'Drive, workbook and activation records'],
  ['05', 'NiW administration', 'Central administrator roles and permissions'],
  ['06', 'Subscriptions and billing', 'Subscription-ready account structure'],
  ['07', 'Platform activity', 'Administrative and security audit trail'],
  ['08', 'System settings', 'Global platform configuration'],
];

export default function ControlCentre() {
  return (
    <main className="control-preview">
      <aside className="control-sidebar">
        <Brand inverse />
        <div className="control-sidebar-label">NIW CONTROL CENTRE</div>
        <div className="sidebar-active">▦ &nbsp; Overview</div>
        {modules.slice(1).map((item) => <div className="sidebar-item" key={item[0]}>{item[1]}</div>)}
        <div className="sidebar-bottom">Central access only<br /><small>School administrators do not see this area.</small></div>
      </aside>
      <section className="control-main">
        <header className="control-topbar"><span>Platform administration / Overview</span><span className="admin-chip">NIW CENTRAL · PREVIEW</span></header>
        <div className="control-content">
          <div className="control-heading"><div><div className="entry-step-label">NIW CENTRAL ADMINISTRATION</div><h1>Control Centre</h1><p>Manage school applications, accounts and independent workspaces.</p></div><span className="preview-label">FOUNDATION PREVIEW</span></div>
          <div className="control-notice">This is a layout preview only. Central authentication, live school records and administrative actions are not connected yet.</div>
          <div className="module-grid">
            {modules.map((item) => <article className="module-card" key={item[0]}><span className="module-index">{item[0]}</span><h2>{item[1]}</h2><p>{item[2]}</p><span className="module-arrow">↗</span></article>)}
          </div>
        </div>
      </section>
    </main>
  );
}