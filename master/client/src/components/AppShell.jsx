import { NavLink, Outlet } from 'react-router-dom';
import {
  Activity,
  AlertOctagon,
  FileText,
  Layers,
  LayoutDashboard,
  LogOut,
  Server,
  Settings,
  Shield,
  Terminal,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { StatusBadge } from './StatusBadge.jsx';
import { SimulatedBanner } from './SimulatedBanner.jsx';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/environments', label: 'Environments', icon: Layers },
  { to: '/devices', label: 'Devices', icon: Server },
  { to: '/monitoring', label: 'Monitoring', icon: Activity },
  { to: '/services', label: 'Services', icon: Wrench },
  { to: '/commands', label: 'Commands', icon: Terminal },
  { to: '/incidents', label: 'Incidents', icon: AlertOctagon },
  { to: '/audit', label: 'Audit Logs', icon: FileText },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function AppShell() {
  const { user, activeOrg, organizations, switchOrganization, logout } = useAuth();

  return (
    <div className="nx-shell">
      <aside className="nx-sidebar" aria-label="Primary Navigation">
        <div className="nx-brand">
          <div className="nx-brand-mark" aria-hidden="true">N</div>
          <div>
            <div className="nx-brand-name">NEXUS</div>
            <div style={{ fontSize: 11, color: 'var(--nx-text-secondary)' }}>Control Plane</div>
          </div>
        </div>

        <nav className="nx-nav-list">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => `nx-nav-link ${isActive ? 'active' : ''}`}
            >
              <Icon size={16} aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div style={{ borderTop: '1px solid var(--nx-border)', paddingTop: 12, marginTop: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--nx-text-secondary)', marginBottom: 8 }}>
            <Shield size={13} style={{ color: 'var(--nx-success)' }} aria-hidden="true" />
            <span>TOTP Protected Session</span>
          </div>
          <button type="button" className="nx-btn nx-btn-sm" style={{ width: '100%' }} onClick={logout}>
            <LogOut size={14} aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <div className="nx-main-wrap">
        <header className="nx-topbar">
          <div className="nx-topbar-left">
            {organizations.length > 1 ? (
              <select
                aria-label="Active Organization"
                className="nx-select"
                style={{ maxWidth: 260 }}
                value={activeOrg?.id || ''}
                onChange={(e) => switchOrganization(e.target.value)}
              >
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name} ({org.role})
                  </option>
                ))}
              </select>
            ) : (
              <span style={{ fontWeight: 600 }}>{activeOrg?.name || 'Workspace'}</span>
            )}
            {activeOrg?.isDemo ? <StatusBadge status="simulated" label="SIMULATED" /> : null}
          </div>

          <div className="nx-topbar-right">
            <span className="nx-badge nx-badge-info" title="Active user role in current organization">
              {activeOrg?.role || 'Viewer'}
            </span>
            <span className="mono" style={{ fontSize: 12.5, color: 'var(--nx-text-secondary)' }}>
              {user?.email}
            </span>
          </div>
        </header>

        <main className="nx-content">
          {activeOrg?.isDemo ? <SimulatedBanner /> : null}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
