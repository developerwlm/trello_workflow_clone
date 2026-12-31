import { useState } from 'react';
import {
  Activity,
  Archive,
  ChevronDown,
  ChevronRight,
  Columns3,
  Download,
  LayoutTemplate,
  Plus,
  Settings,
  Users,
} from 'lucide-react';
import styles from './Sidebar.module.css';

export default function Sidebar({
  activeTab,
  activeWorkspaceId = '',
  workspaces = [],
  onSelectTab,
  onSelectWorkspaceBoards,
  userName,
  archivedCount = 0,
  onOpenArchived,
  onOpenMembers,
  onQuickInvite,
  onOpenSettings,
  onOpenExport,
  onCreateWorkspace,
}) {
  const [expandedIds, setExpandedIds] = useState({});

  const list =
    workspaces.length > 0
      ? workspaces
      : [{ _id: 'default', name: 'TaskBoard Workspace' }];

  function isExpanded(wsId, index) {
    if (Object.prototype.hasOwnProperty.call(expandedIds, wsId)) {
      return expandedIds[wsId];
    }
    return index === 0;
  }

  function toggleExpanded(wsId, current) {
    setExpandedIds((prev) => ({ ...prev, [wsId]: !current }));
  }

  return (
    <aside className={styles.sidebar} aria-label="Workspace navigation">
      <nav className={styles.navList}>
        <button
          type="button"
          className={`${styles.navItem} ${activeTab === 'boards' ? styles.navItemActive : ''}`}
          onClick={() => onSelectTab('boards')}
        >
          <Columns3 size={16} aria-hidden="true" />
          <span>Boards</span>
        </button>

        <button
          type="button"
          className={`${styles.navItem} ${activeTab === 'templates' ? styles.navItemActive : ''}`}
          onClick={() => onSelectTab('templates')}
        >
          <LayoutTemplate size={16} aria-hidden="true" />
          <span>Templates</span>
        </button>

        <button
          type="button"
          className={`${styles.navItem} ${activeTab === 'home' ? styles.navItemActive : ''}`}
          onClick={() => onSelectTab('home')}
        >
          <Activity size={16} aria-hidden="true" />
          <span>Home</span>
        </button>
      </nav>

      <div className={styles.divider} />

      <div className={styles.workspaceHeader}>
        <span>Workspaces</span>
        {onCreateWorkspace && (
          <button
            type="button"
            className={styles.addWsBtn}
            title="Create Workspace"
            aria-label="Create Workspace"
            onClick={onCreateWorkspace}
          >
            <Plus size={14} />
          </button>
        )}
      </div>

      {list.map((ws, idx) => {
        const wsId = ws._id;
        const expanded = isExpanded(wsId, idx);
        const wsInitial = (ws.name?.[0] || userName?.[0] || 'T').toUpperCase();
        const isWsBoardsActive =
          activeTab === 'workspace_boards' && activeWorkspaceId === wsId;

        return (
          <div key={wsId} className={styles.workspaceBlock}>
            <button
              type="button"
              className={styles.workspaceToggle}
              aria-expanded={expanded}
              onClick={() => toggleExpanded(wsId, expanded)}
            >
              <span className={styles.workspaceBadge}>
                <span className={styles.workspaceIcon} aria-hidden="true">
                  {wsInitial}
                </span>
                <span className={styles.workspaceName}>{ws.name}</span>
              </span>
              {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            </button>

            {expanded && (
              <div className={styles.subMenu}>
                <button
                  type="button"
                  className={`${styles.subItem} ${isWsBoardsActive ? styles.subItemActive : ''}`}
                  onClick={() => {
                    if (onSelectWorkspaceBoards) {
                      onSelectWorkspaceBoards(wsId);
                    } else {
                      onSelectTab('boards');
                    }
                  }}
                >
                  <span className={styles.subItemLeft}>
                    <Columns3 size={14} aria-hidden="true" />
                    <span>Boards</span>
                  </span>
                </button>

                <div className={styles.subItemRow}>
                  <button
                    type="button"
                    className={styles.subItem}
                    onClick={() => onOpenMembers && onOpenMembers(wsId)}
                  >
                    <span className={styles.subItemLeft}>
                      <Users size={14} aria-hidden="true" />
                      <span>Members</span>
                    </span>
                  </button>
                  {onQuickInvite && (
                    <button
                      type="button"
                      className={styles.inlineInviteBtn}
                      aria-label={`Invite Workspace members to ${ws.name}`}
                      title="Invite Workspace members"
                      onClick={(e) => {
                        e.stopPropagation();
                        onQuickInvite(wsId);
                      }}
                    >
                      <Plus size={14} />
                    </button>
                  )}
                </div>

                {onOpenSettings && (
                  <button
                    type="button"
                    className={styles.subItem}
                    onClick={() => onOpenSettings(wsId)}
                  >
                    <span className={styles.subItemLeft}>
                      <Settings size={14} aria-hidden="true" />
                      <span>Settings</span>
                    </span>
                  </button>
                )}

                {onOpenExport && (
                  <button
                    type="button"
                    className={styles.subItem}
                    onClick={() => onOpenExport(wsId)}
                  >
                    <span className={styles.subItemLeft}>
                      <Download size={14} aria-hidden="true" />
                      <span>Export</span>
                    </span>
                  </button>
                )}

                {idx === 0 && (
                  <button
                    type="button"
                    className={styles.subItem}
                    onClick={onOpenArchived}
                  >
                    <span className={styles.subItemLeft}>
                      <Archive size={14} aria-hidden="true" />
                      <span>Closed boards</span>
                    </span>
                    {archivedCount > 0 && (
                      <span className={styles.countPill}>{archivedCount}</span>
                    )}
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </aside>
  );
}
