import { useEffect, type ReactNode } from 'react';
import Brand from '../Brand';
import { useCentralAuth } from '../../context/CentralAuthContext';

interface CentralLayoutProps {
  children: ReactNode;
  title: string;
  subtitle?: string;
  active?: 'overview' | 'applications';
}

export default function CentralLayout({ children, title, subtitle, active = 'overview' }: CentralLayoutProps) {
  const { user, loading, logout } = useCentralAuth();

  useEffect(() => {
    if (!loading && !user) window.location.assign('/control-centre/login');
  }, [loading, user]);

  if (loading || !user) {
    return <main className="central-loading"><div className="central-loading-mark">NiW</div><strong>Verifying central access…</strong></main>;
  }

  const isSuperAdmin = user.role === 'NIW_SUPER_ADMIN';

  return (
    <div className="central-workspace">
      <aside className="central-sidebar">
        <Brand inverse />
        <div className="central-sidebar-section">NIW CONTROL CENTRE</div>
        <a className={active === 'overview' ? 'central-nav-item is-active' : 'central-nav-item'} href="/control-centre"><span>▦</span> Overview</a>
        <a className={active === 'applications' ? 'central-nav-item is-active' : 'central-nav-item'} href="/control-centre/applications"><span>▤</span> School applications</a>
        <div className="central-sidebar-section central-sidebar-section--spaced">PLATFORM MANAGEMENT</div>
        <div className="central-nav-disabled"><span>⌂</span> School directory <small>Next phase</small></div>
        <div className="central-nav-disabled"><span>▧</span> Workspace provisioning <small>Next phase</small></div>
        {isSuperAdmin && <div className="central-nav-disabled"><span>♙</span> NiW administrators <small>Next phase</small></div>}
        <div className="central-sidebar-bottom">
          <div className="central-user-avatar">{user.displayName.trim().charAt(0).toUpperCase() || 'N'}</div>
          <div className="central-user-info"><strong>{user.displayName}</strong><small>{isSuperAdmin ? 'Super Administrator' : 'Operations Administrator'}</small></div>
          <button type="button" className="central-logout" onClick={() => void logout()} aria-label="Sign out" title="Sign out">↗</button>
        </div>
      </aside>
      <main className="central-main">
        <header className="central-topbar">
          <div className="central-breadcrumb"><span>NiW Control Centre</span><b>/</b><strong>{title}</strong></div>
          <div className="central-topbar-user"><span className="central-status-dot" /> Secure central session</div>
        </header>
        <div className="central-content">
          <div className="central-page-heading"><div><span className="central-eyebrow">NIW PLATFORM ADMINISTRATION</span><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div><span className="central-role-chip">{isSuperAdmin ? 'SUPER ADMINISTRATOR' : 'OPERATIONS ADMINISTRATOR'}</span></div>
          {children}
        </div>
      </main>
    </div>
  );
}
