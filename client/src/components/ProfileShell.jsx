import { useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Columns3,
  CreditCard,
  Download,
  FlaskConical,
  KeyRound,
  Menu,
  Settings,
  ShieldCheck,
  User,
  Users,
  X,
} from 'lucide-react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import useAuth from '../hooks/useAuth';
import styles from './ProfileShell.module.css';

export default function ProfileShell({
  title,
  workspaceName = 'TaskBoard Workspace',
  workspaceId = '',
  children,
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const handle = user?.username || 'me';
  const basePath = `/u/${handle}`;
  const wsQuery = workspaceId ? `?ws=${encodeURIComponent(workspaceId)}` : '';

  function handleBack() {
    if (window.history.state?.idx > 0) {
      navigate(-1);
    } else {
      navigate(`${basePath}/boards`);
    }
  }

  const personalLinks = [
    { to: `${basePath}/profile`, label: 'Profile and Visibility', icon: User },
    { to: `${basePath}/activity`, label: 'Activity', icon: Activity },
    { to: `${basePath}/cards`, label: 'Cards', icon: CreditCard },
    { to: `${basePath}/account`, label: 'Settings', icon: Settings, end: true },
    { to: `${basePath}/account/applications`, label: 'Applications', icon: KeyRound },
    { to: `${basePath}/labs`, label: 'Labs', icon: FlaskConical, badge: 'Labs' },
  ];

  function renderSidebarContent(onNavigate) {
    return (
      <>
        <div>
          <h2 className={styles.sectionHeading}>Personal Settings</h2>
          <nav className={styles.navGroup} aria-label="Personal Settings">
            {personalLinks.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={Boolean(item.end)}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`
                  }
                >
                  <span className={styles.navLinkLeft}>
                    <Icon size={15} aria-hidden="true" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge && <span className={styles.labsPill}>{item.badge}</span>}
                </NavLink>
              );
            })}
          </nav>

          <h2 className={styles.sectionHeading}>Workspace</h2>
          <div className={styles.workspaceRow}>
            <span className={styles.workspaceBadge} aria-hidden="true">
              {(workspaceName?.[0] || user?.name?.[0] || 'T').toUpperCase()}
            </span>
            <span>{workspaceName}</span>
          </div>
          <nav className={styles.navGroup} aria-label="Workspace">
            <Link to={`${basePath}/boards`} className={styles.navLink} onClick={onNavigate}>
              <span className={styles.navLinkLeft}>
                <Columns3 size={15} aria-hidden="true" />
                <span>Boards</span>
              </span>
            </Link>
            <NavLink
              to={`/workspace/members${wsQuery}`}
              onClick={onNavigate}
              className={({ isActive }) =>
                `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`
              }
            >
              <span className={styles.navLinkLeft}>
                <Users size={15} aria-hidden="true" />
                <span>Members</span>
              </span>
            </NavLink>
            <NavLink
              to={`/workspace/settings${wsQuery}`}
              onClick={onNavigate}
              className={({ isActive }) =>
                `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`
              }
            >
              <span className={styles.navLinkLeft}>
                <Settings size={15} aria-hidden="true" />
                <span>Settings</span>
              </span>
            </NavLink>
            <NavLink
              to={`/workspace/export${wsQuery}`}
              onClick={onNavigate}
              className={({ isActive }) =>
                `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`
              }
            >
              <span className={styles.navLinkLeft}>
                <Download size={15} aria-hidden="true" />
                <span>Export</span>
              </span>
            </NavLink>
            {user?.securityRole === 'security_admin' && (
              <NavLink
                to="/security"
                onClick={onNavigate}
                className={({ isActive }) =>
                  `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`
                }
              >
                <span className={styles.navLinkLeft}>
                  <ShieldCheck size={15} aria-hidden="true" />
                  <span>Security Console</span>
                </span>
              </NavLink>
            )}
          </nav>
        </div>

        <footer className={styles.footerBadgeWrap}>
          <span className={styles.premiumPill}>TASKBOARD PRO</span>
        </footer>
      </>
    );
  }

  return (
    <div className={styles.shell}>
      <aside
        className={`${styles.sidebar} ${collapsed ? styles.sidebarCollapsed : ''}`}
        aria-label="Account navigation"
      >
        <div className={styles.sidebarInner} style={{ display: collapsed ? 'none' : 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '100%' }}>
          {renderSidebarContent(undefined)}
        </div>

        <button
          type="button"
          className={styles.collapseToggle}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          onClick={() => setCollapsed((p) => !p)}
        >
          {collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
        </button>
      </aside>

      {mobileOpen && (
        <div
          className={styles.mobileDrawerBackdrop}
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileOpen(false);
          }}
        >
          <div className={styles.mobileDrawer}>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
              <button
                type="button"
                className={styles.closeBtn}
                style={{ width: 32, height: 32 }}
                aria-label="Close navigation menu"
                onClick={() => setMobileOpen(false)}
              >
                <X size={16} />
              </button>
            </div>
            {renderSidebarContent(() => setMobileOpen(false))}
          </div>
        </div>
      )}

      <div className={styles.mainArea}>
        <div className={styles.topBar}>
          <div className={styles.topBarLeft}>
            <button
              type="button"
              className={styles.backBtn}
              onClick={handleBack}
              aria-label="Go back"
            >
              <ArrowLeft size={15} aria-hidden="true" />
              <span>Back</span>
            </button>
            <button
              type="button"
              className={styles.mobileMenuBtn}
              onClick={() => setMobileOpen(true)}
            >
              <Menu size={16} />
              <span>{title || 'Menu'}</span>
            </button>
          </div>

          <Link to={`${basePath}/boards`} className={styles.closeBtn} aria-label="Close and return to boards">
            <X size={18} />
          </Link>
        </div>

        <main className={styles.content}>{children}</main>
      </div>
    </div>
  );
}
