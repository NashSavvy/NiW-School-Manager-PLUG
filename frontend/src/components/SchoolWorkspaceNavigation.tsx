import { useState } from 'react';
import Brand from './Brand';

type Props = { activePath: string; administratorEmail?: string };

const NAVIGATION = [
  { key: '/school', label: 'Dashboard', icon: '⌂' },
  { key: '/school/learners', label: 'Learners', icon: '♧' },
  { key: '/school/staff', label: 'Staff', icon: '♙' },
  { key: '/school/academics', label: 'Academics', icon: '▤' },
  { key: '/school/attendance', label: 'Attendance', icon: '◷' },
  { key: '/school/finance', label: 'Fees and Finance', icon: '₵' },
  { key: '/school/reports', label: 'Reports', icon: '▥' },
];

export default function SchoolWorkspaceNavigation({ activePath, administratorEmail = '' }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <>
      <header className="school-mobile-brandbar">
        <div className="school-mobile-brand"><Brand /></div>
        <button
          type="button"
          className="school-mobile-menu-toggle"
          aria-label={menuOpen ? 'Close school navigation menu' : 'Open school navigation menu'}
          aria-expanded={menuOpen}
          aria-controls="school-workspace-navigation"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span aria-hidden="true">{menuOpen ? '×' : '☰'}</span>
        </button>
      </header>

      <aside className={menuOpen ? 'school-sidebar is-open' : 'school-sidebar'}>
        <div className="school-sidebar-header">
          <div className="school-sidebar-brand"><Brand /></div>
        </div>

        <nav className="school-sidebar-nav" id="school-workspace-navigation" aria-label="School workspace navigation">
          <div className="school-sidebar-label">WORKSPACE</div>
          <a className={activePath === '/school' ? 'school-nav-item is-active' : 'school-nav-item'} href="/school" aria-current={activePath === '/school' ? 'page' : undefined} onClick={() => setMenuOpen(false)}>
            <span aria-hidden="true">⌂</span>Dashboard
          </a>
          <div className="school-sidebar-label school-sidebar-label--spaced">SCHOOL MANAGEMENT</div>
          {NAVIGATION.slice(1).map((item) => (
            <a
              className={activePath === item.key ? 'school-nav-item is-active' : 'school-nav-item'}
              href={item.key}
              key={item.key}
              aria-current={activePath === item.key ? 'page' : undefined}
              onClick={() => setMenuOpen(false)}
            >
              <span aria-hidden="true">{item.icon}</span>{item.label}
            </a>
          ))}
          {administratorEmail ? (
            <div className="school-sidebar-footer">
              <span className="school-user-avatar">{administratorEmail.slice(0, 1).toUpperCase()}</span>
              <div className="school-user-details">
                <strong>{administratorEmail}</strong>
                <small>School Administrator</small>
              </div>
            </div>
          ) : null}
        </nav>
      </aside>
    </>
  );
}
