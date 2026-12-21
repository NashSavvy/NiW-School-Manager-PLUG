import Brand from './Brand';

export default function SiteHeader() {
  return (
    <header className="site-header">
      <div className="container header-inner">
        <Brand />
        <nav className="main-nav" aria-label="Main navigation">
          <a href="#platform">Platform</a>
          <a href="#capabilities">Capabilities</a>
          <a href="#schools">For schools</a>
        </nav>
        <div className="header-actions">
          <a className="button button--quiet" href="/login">School login</a>
          <a className="button button--primary" href="/register">Register your school <span aria-hidden="true">↗</span></a>
        </div>
      </div>
    </header>
  );
}