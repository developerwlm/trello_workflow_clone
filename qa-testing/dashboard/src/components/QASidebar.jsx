import {
  Activity,
  Bug,
  Camera,
  Database,
  FileText,
  Globe,
  LayoutDashboard,
  Link2,
  Monitor,
  Server,
  Settings,
  ShieldCheck,
  Terminal,
  Users,
} from 'lucide-react';
import styles from '../App.module.css';

export const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'frontend', label: 'Frontend Testing', icon: Globe },
  { id: 'api', label: 'Backend API Testing', icon: Server },
  { id: 'user-roles', label: 'User Role Testing', icon: Users },
  { id: 'database', label: 'Database Testing', icon: Database },
  { id: 'integration', label: 'Integration Testing', icon: Link2 },
  { id: 'security', label: 'Security Testing', icon: ShieldCheck },
  { id: 'live-browser', label: 'Live Browser', icon: Monitor },
  { id: 'gallery', label: 'Screenshot Gallery', icon: Camera },
  { id: 'bugs', label: 'Bug Tracker', icon: Bug },
  { id: 'logs', label: 'Execution Logs', icon: Terminal },
  { id: 'reports', label: 'Test Reports', icon: FileText },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function QASidebar({ activeSection, onSelectSection, state, bugs = [] }) {
  const openBugs = bugs.filter((b) => b.fixStatus === 'Open').length;

  function getBadge(id) {
    if (id === 'bugs' && openBugs > 0) {
      return <span className={`${styles.navBadge} ${styles.navBadgeErr}`}>{openBugs}</span>;
    }
    if (id === 'live-browser' && state?.liveBrowser?.status === 'running') {
      return <Activity size={13} color="#2563eb" />;
    }
    const mod = state?.modules?.[id];
    if (mod && mod.total > 0) {
      return (
        <span className={`${styles.navBadge} ${mod.failed > 0 ? styles.navBadgeErr : ''}`}>
          {mod.passed}/{mod.total}
        </span>
      );
    }
    return null;
  }

  return (
    <aside className={styles.sidebar} aria-label="QA Navigation">
      <div className={styles.brand}>
        <div className={styles.brandTitle}>
          <ShieldCheck size={18} color="#2563eb" />
          <span>TaskBoard QA Hub</span>
        </div>
        <div className={styles.brandSub}>MERN Automated Test &amp; Security Control</div>
      </div>

      <nav className={styles.navList}>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`${styles.navBtn} ${active ? styles.navBtnActive : ''}`}
              onClick={() => onSelectSection(item.id)}
            >
              <span className={styles.navLeft}>
                <Icon size={15} aria-hidden="true" />
                <span>{item.label}</span>
              </span>
              {getBadge(item.id)}
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
