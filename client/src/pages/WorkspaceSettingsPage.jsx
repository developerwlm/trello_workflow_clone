import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ChevronDown,
  Download,
  Globe,
  Lock,
  LogOut,
  Pencil,
  ShieldCheck,
  Sparkles,
  UserPlus,
  X,
  Zap,
} from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import boardApi from '../api/boardApi';
import securityApi from '../api/securityApi';
import workspaceApi from '../api/workspaceApi';
import { getApiErrorMessage } from '../api/axios';
import ProfileShell from '../components/ProfileShell';
import SkylineBackdrop from '../components/SkylineBackdrop';
import { useToast } from '../context/ToastContext';
import useAuth from '../hooks/useAuth';
import { formatRelativeTime, getInitials, isSkylineTheme } from '../utils/boardThemes';
import { buildWorkspaceExcelBlob } from '../utils/xlsxExport';
import styles from './WorkspaceSettingsPage.module.css';

function formatHandle(u) {
  if (u?.username) return `@${u.username}`;
  const prefix = String(u?.email || 'user').split('@')[0] || 'user';
  return `@${prefix.replace(/[^a-zA-Z0-9._-]/g, '')}`;
}

export default function WorkspaceSettingsPage() {
  const { section } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();

  const activeKey = ['members', 'settings', 'export'].includes(section) ? section : 'members';
  const requestedWsId = searchParams.get('ws') || '';

  const [workspaces, setWorkspaces] = useState([]);
  const [boards, setBoards] = useState([]);
  const [closedBoards, setClosedBoards] = useState([]);
  const [loading, setLoading] = useState(true);

  // Members state
  const [memberTab, setMemberTab] = useState('members'); // 'members' | 'admins' | 'guests'
  const [memberFilter, setMemberFilter] = useState('');
  const [openBoardsDropdownId, setOpenBoardsDropdownId] = useState(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteBoardId, setInviteBoardId] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('normal');
  const [inviting, setInviting] = useState(false);

  // Workspace Settings edit & popovers
  const [editingIdentity, setEditingIdentity] = useState(false);
  const [identityForm, setIdentityForm] = useState({
    name: '',
    shortName: '',
    website: '',
    description: '',
  });
  const [savingSetting, setSavingSetting] = useState(false);
  const [openSettingMenu, setOpenSettingMenu] = useState(null);
  const [domainDraft, setDomainDraft] = useState('');

  // Export state
  const [exporting, setExporting] = useState(false);

  const loadWorkspaceData = useCallback(async () => {
    setLoading(true);
    try {
      const [wsList, activeList, archivedList] = await Promise.all([
        workspaceApi.getWorkspaces(),
        boardApi.getBoards({ archived: 'false' }),
        boardApi.getBoards({ archived: 'true' }),
      ]);
      setWorkspaces(wsList);
      setBoards(activeList);
      setClosedBoards(archivedList);
      if (activeList.length > 0) {
        setInviteBoardId((prev) => prev || activeList[0]._id);
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not load Workspace data'));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  const activeWorkspace = useMemo(() => {
    if (requestedWsId) {
      const found = workspaces.find((w) => w._id === requestedWsId);
      if (found) return found;
    }
    return workspaces[0] || null;
  }, [workspaces, requestedWsId]);

  useEffect(() => {
    if (!activeWorkspace || editingIdentity) return;
    setIdentityForm({
      name: activeWorkspace.name || '',
      shortName: activeWorkspace.shortName || '',
      website: activeWorkspace.website || '',
      description: activeWorkspace.description || '',
    });
    setDomainDraft(activeWorkspace.settings?.allowedDomain || '');
  }, [activeWorkspace, editingIdentity]);

  useEffect(() => {
    function handleEsc(e) {
      if (e.key === 'Escape') {
        setInviteOpen(false);
        setOpenBoardsDropdownId(null);
        setOpenSettingMenu(null);
      }
    }
    function handleOutside(e) {
      if (openBoardsDropdownId && !e.target.closest('[data-boards-dropdown]')) {
        setOpenBoardsDropdownId(null);
      }
      if (openSettingMenu && !e.target.closest('[data-setting-popover]')) {
        setOpenSettingMenu(null);
      }
    }
    window.addEventListener('keydown', handleEsc);
    document.addEventListener('mousedown', handleOutside);
    return () => {
      window.removeEventListener('keydown', handleEsc);
      document.removeEventListener('mousedown', handleOutside);
    };
  }, [inviteOpen, openBoardsDropdownId, openSettingMenu]);

  // Filter boards belonging to activeWorkspace (index 0 captures legacy unlinked boards)
  const workspaceBoards = useMemo(() => {
    if (!activeWorkspace) return boards;
    const isPrimary = workspaces[0]?._id === activeWorkspace._id;
    return boards.filter((b) => {
      const bWs = typeof b.workspace === 'string' ? b.workspace : b.workspace?._id;
      if (!bWs) return isPrimary;
      return bWs === activeWorkspace._id;
    });
  }, [boards, workspaces, activeWorkspace]);

  useEffect(() => {
    if (workspaceBoards.length === 0) {
      setInviteBoardId('');
      return;
    }
    setInviteBoardId((prev) =>
      prev && workspaceBoards.some((b) => b._id === prev) ? prev : workspaceBoards[0]._id
    );
  }, [workspaceBoards]);

  const workspaceClosedBoards = useMemo(() => {
    if (!activeWorkspace) return closedBoards;
    const isPrimary = workspaces[0]?._id === activeWorkspace._id;
    return closedBoards.filter((b) => {
      const bWs = typeof b.workspace === 'string' ? b.workspace : b.workspace?._id;
      if (!bWs) return isPrimary;
      return bWs === activeWorkspace._id;
    });
  }, [closedBoards, workspaces, activeWorkspace]);

  // Build map of userId -> boards inside this workspace
  const userBoardsMap = useMemo(() => {
    const map = new Map();
    for (const board of workspaceBoards) {
      for (const entry of board.members || []) {
        const u = entry.user;
        if (!u?._id) continue;
        if (!map.has(u._id)) {
          map.set(u._id, {
            user: u,
            boards: [],
            lastActiveAt: board.updatedAt,
          });
        }
        const bucket = map.get(u._id);
        bucket.boards.push({
          _id: board._id,
          title: board.title,
          background: board.background,
          role: entry.role,
          myRoleOnBoard: board.myRole,
        });
        if (board.updatedAt && new Date(board.updatedAt) > new Date(bucket.lastActiveAt || 0)) {
          bucket.lastActiveAt = board.updatedAt;
        }
      }
    }
    return map;
  }, [workspaceBoards]);

  const workspaceMemberIds = useMemo(
    () =>
      new Set(
        (activeWorkspace?.members || []).map((m) =>
          m.user?._id ? m.user._id : String(m.user)
        )
      ),
    [activeWorkspace]
  );

  const workspaceMembers = useMemo(() => {
    return (activeWorkspace?.members || [])
      .filter((m) => m.user && typeof m.user === 'object')
      .map((m) => {
        const boardData = userBoardsMap.get(m.user._id);
        return {
          _id: m.user._id,
          user: m.user,
          wsRole: m.role,
          joinedAt: m.joinedAt,
          lastActiveAt: boardData?.lastActiveAt || activeWorkspace?.updatedAt || m.joinedAt,
          boards: boardData?.boards || [],
        };
      })
      .sort((a, b) => {
        if (a._id === user?._id) return -1;
        if (b._id === user?._id) return 1;
        if (a.wsRole !== b.wsRole) return a.wsRole === 'admin' ? -1 : 1;
        return a.user.name.localeCompare(b.user.name);
      });
  }, [activeWorkspace, userBoardsMap, user?._id]);

  const adminMembers = useMemo(
    () => workspaceMembers.filter((m) => m.wsRole === 'admin'),
    [workspaceMembers]
  );

  const guestCollaborators = useMemo(() => {
    const guests = [];
    for (const [uid, info] of userBoardsMap.entries()) {
      if (!workspaceMemberIds.has(uid)) {
        guests.push({
          _id: uid,
          user: info.user,
          wsRole: 'guest',
          lastActiveAt: info.lastActiveAt,
          boards: info.boards,
        });
      }
    }
    return guests;
  }, [userBoardsMap, workspaceMemberIds]);

  const visibleMembers = useMemo(() => {
    const pool =
      memberTab === 'admins'
        ? adminMembers
        : memberTab === 'guests'
          ? guestCollaborators
          : workspaceMembers;

    const q = memberFilter.trim().toLowerCase();
    if (!q) return pool;
    return pool.filter((m) => {
      const u = m.user;
      return (
        u.name?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        formatHandle(u).toLowerCase().includes(q)
      );
    });
  }, [memberTab, adminMembers, guestCollaborators, workspaceMembers, memberFilter]);

  const isWsAdmin = activeWorkspace?.myRole === 'admin';

  async function patchWorkspace(payload, successMsg = 'Workspace settings updated') {
    if (!activeWorkspace || savingSetting) return;
    setSavingSetting(true);
    try {
      const updated = await workspaceApi.updateWorkspace(activeWorkspace._id, payload);
      setWorkspaces((prev) => prev.map((w) => (w._id === updated._id ? updated : w)));
      toast.success(successMsg);
      setOpenSettingMenu(null);
      setEditingIdentity(false);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not update Workspace'));
    } finally {
      setSavingSetting(false);
    }
  }

  async function handleInviteSubmit(e) {
    e.preventDefault();
    const trimmedEmail = inviteEmail.trim();
    if (!activeWorkspace || !trimmedEmail || inviting) return;

    setInviting(true);
    try {
      const updated = await workspaceApi.inviteMember(activeWorkspace._id, {
        email: trimmedEmail,
        role: inviteRole,
        ...(inviteBoardId ? { boardId: inviteBoardId } : {}),
      });
      setWorkspaces((prev) => prev.map((w) => (w._id === updated._id ? updated : w)));
      toast.success(`Added ${trimmedEmail} to ${activeWorkspace.name}`);
      setInviteEmail('');
      setInviteOpen(false);
      loadWorkspaceData();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not invite member'));
    } finally {
      setInviting(false);
    }
  }

  async function handleRoleChange(memberId, nextRole) {
    if (!activeWorkspace) return;
    try {
      const updated = await workspaceApi.updateMemberRole(activeWorkspace._id, memberId, nextRole);
      setWorkspaces((prev) => prev.map((w) => (w._id === updated._id ? updated : w)));
      toast.success(`Role updated to ${nextRole === 'admin' ? 'Admin' : 'Normal'}`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not change role'));
    }
  }

  async function handleRemoveOrLeave(memberId, name) {
    if (!activeWorkspace) return;
    const isSelf = memberId === user?._id;
    try {
      const updated = await workspaceApi.removeMember(activeWorkspace._id, memberId);
      if (isSelf) {
        toast.info(`Left ${activeWorkspace.name}`);
        navigate('/boards');
        return;
      }
      setWorkspaces((prev) => prev.map((w) => (w._id === updated._id ? updated : w)));
      toast.info(`Removed ${name} from Workspace`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not remove member'));
    }
  }

  async function handleRemoveFromBoard(boardId, userId, name) {
    try {
      await boardApi.removeMember(boardId, userId);
      toast.info(`Removed ${name} from board`);
      loadWorkspaceData();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not remove member from board'));
    }
  }

  async function handleReopenBoard(boardId) {
    try {
      await boardApi.updateBoard(boardId, { isArchived: false });
      toast.success('Board reopened');
      loadWorkspaceData();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to reopen board'));
    }
  }

  async function handleExportWorkspace() {
    if (exporting) return;
    setExporting(true);
    try {
      const detailedBoards = await Promise.all(
        workspaceBoards.map(async (b) => {
          const data = await boardApi.getBoardById(b._id);
          return {
            board: data.board,
            lists: data.lists,
            cards: data.cards,
          };
        })
      );

      const blob = buildWorkspaceExcelBlob({
        workspace: activeWorkspace,
        account: user,
        detailedBoards,
        closedBoards: workspaceClosedBoards,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      const rawSlug = activeWorkspace?.shortName || activeWorkspace?.name || 'workspace';
      const safeSlug =
        rawSlug
          .toLowerCase()
          .replace(/[^a-z0-9-_]+/g, '-')
          .replace(/^-|-$/g, '') || 'workspace';
      a.href = url;
      a.download = `taskboard-${safeSlug}-export-${dateStr}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      if (activeWorkspace?._id) {
        securityApi
          .recordExportEvent({
            workspaceId: activeWorkspace._id,
            exportFormat: 'xlsx',
            boardCount: workspaceBoards.length,
          })
          .catch(() => {});
      }
      toast.success('Workspace Excel export downloaded');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to export workspace'));
    } finally {
      setExporting(false);
    }
  }

  const pageTitle =
    activeKey === 'settings'
      ? 'Workspace settings'
      : activeKey === 'export'
        ? 'Export workspace'
        : 'Collaborators';

  const wsSettings = activeWorkspace?.settings || {};

  return (
    <ProfileShell
      title={pageTitle}
      workspaceName={activeWorkspace?.name || 'TaskBoard Workspace'}
      workspaceId={activeWorkspace?._id || ''}
    >
      {workspaces.length > 1 && (
        <div className={styles.wsSwitcherBar}>
          <label htmlFor="active-ws-picker" className={styles.wsSwitcherLabel}>
            Workspace:
          </label>
          <select
            id="active-ws-picker"
            className={styles.wsSwitcherSelect}
            value={activeWorkspace?._id || ''}
            onChange={(e) => setSearchParams({ ws: e.target.value })}
          >
            {workspaces.map((w) => (
              <option key={w._id} value={w._id}>
                {w.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* WORKSPACE: MEMBERS */}
      {activeKey === 'members' && (
        <section aria-label="Collaborators">
          <h1 className={styles.pageTitle}>
            Collaborators ({workspaceMembers.length + guestCollaborators.length})
          </h1>

          <div className={styles.tabsRow} role="tablist" aria-label="Collaborator groups">
            <button
              type="button"
              role="tab"
              aria-selected={memberTab === 'members'}
              className={`${styles.tabBtn} ${memberTab === 'members' ? styles.tabBtnActive : ''}`}
              onClick={() => setMemberTab('members')}
            >
              Members ({workspaceMembers.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={memberTab === 'admins'}
              className={`${styles.tabBtn} ${memberTab === 'admins' ? styles.tabBtnActive : ''}`}
              onClick={() => setMemberTab('admins')}
            >
              Admins ({adminMembers.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={memberTab === 'guests'}
              className={`${styles.tabBtn} ${memberTab === 'guests' ? styles.tabBtnActive : ''}`}
              onClick={() => setMemberTab('guests')}
            >
              Guests ({guestCollaborators.length})
            </button>
          </div>

          <div className={styles.collaboratorIntroRow}>
            <p className={styles.introCopy}>
              {memberTab === 'guests'
                ? 'Guests are external collaborators added to individual boards inside this Workspace.'
                : 'Workspace members can view Workspace-visible boards, collaborate across cards, and create new boards.'}
            </p>
            <button
              type="button"
              className={styles.primaryCta}
              disabled={!isWsAdmin}
              title={isWsAdmin ? 'Invite user by email' : 'Only Workspace admins can invite members'}
              onClick={() => setInviteOpen(true)}
            >
              <UserPlus size={15} aria-hidden="true" />
              <span>Invite Workspace members</span>
            </button>
          </div>

          <div className={styles.filterInputRow}>
            <input
              type="search"
              className={styles.filterInput}
              placeholder="Filter by name"
              aria-label="Filter collaborators by name"
              value={memberFilter}
              onChange={(e) => setMemberFilter(e.target.value)}
            />
          </div>

          {loading ? (
            <div className={styles.emptyBox}>Loading collaborators...</div>
          ) : visibleMembers.length === 0 ? (
            <div className={styles.emptyBox}>
              {memberTab === 'guests'
                ? 'There are no outside board guests in this Workspace.'
                : 'No matching collaborators found.'}
            </div>
          ) : (
            <div className={styles.memberList}>
              {visibleMembers.map((entry) => {
                const u = entry.user;
                const isSelf = entry._id === user?._id;
                const dropdownOpen = openBoardsDropdownId === entry._id;

                return (
                  <div key={entry._id} className={styles.memberRow}>
                    <div className={styles.memberIdentity}>
                      <span className={styles.memberAvatar}>
                        {u.avatarUrl ? (
                          <img src={u.avatarUrl} alt={u.name} className={styles.avatarImg} />
                        ) : (
                          getInitials(u.name)
                        )}
                        {entry.wsRole === 'admin' && (
                          <span
                            className={styles.adminShield}
                            title="Workspace Admin"
                            aria-hidden="true"
                          >
                            <ShieldCheck size={10} />
                          </span>
                        )}
                      </span>

                      <div className={styles.memberNameBlock}>
                        <div className={styles.memberName}>{u.name}</div>
                        <div className={styles.memberHandle}>{formatHandle(u)}</div>
                      </div>
                    </div>

                    <div className={styles.memberActivityMeta}>
                      {entry.lastActiveAt
                        ? `Last active ${formatRelativeTime(entry.lastActiveAt)}`
                        : 'Active'}
                    </div>

                    <div className={styles.memberControls}>
                      <div className={styles.boardsDropWrap} data-boards-dropdown>
                        <button
                          type="button"
                          className={styles.controlPill}
                          aria-expanded={dropdownOpen}
                          onClick={() =>
                            setOpenBoardsDropdownId((prev) =>
                              prev === entry._id ? null : entry._id
                            )
                          }
                        >
                          <span>Boards ({entry.boards.length})</span>
                          <ChevronDown size={14} aria-hidden="true" />
                        </button>

                        {dropdownOpen && (
                          <div className={styles.boardsDropMenu} role="dialog" aria-label="Member boards">
                            <div className={styles.boardsDropHeader}>
                              Member on {entry.boards.length} board(s)
                            </div>
                            {entry.boards.length === 0 ? (
                              <div className={styles.boardsDropEmpty}>No boards yet</div>
                            ) : (
                              entry.boards.map((b) => (
                                <div key={b._id} className={styles.boardsDropRow}>
                                  <Link
                                    to={`/boards/${b._id}`}
                                    className={styles.boardsDropLink}
                                    onClick={() => setOpenBoardsDropdownId(null)}
                                  >
                                    <span
                                      className={styles.miniSwatch}
                                      style={{ background: b.background || '#0079BF' }}
                                    >
                                      {isSkylineTheme(b.background) && (
                                        <SkylineBackdrop compact />
                                      )}
                                    </span>
                                    <span className={styles.boardsDropTitle}>{b.title}</span>
                                  </Link>
                                  <span className={styles.boardsDropRole}>{b.role}</span>
                                  {!isSelf && b.myRoleOnBoard === 'owner' && (
                                    <button
                                      type="button"
                                      className={styles.boardsDropRemove}
                                      title={`Remove ${u.name} from ${b.title}`}
                                      onClick={() => handleRemoveFromBoard(b._id, entry._id, u.name)}
                                    >
                                      <X size={13} />
                                    </button>
                                  )}
                                </div>
                              ))
                            )}
                          </div>
                        )}
                      </div>

                      {entry.wsRole !== 'guest' && (
                        isWsAdmin ? (
                          <select
                            aria-label={`Role for ${u.name}`}
                            className={styles.roleSelectPill}
                            value={entry.wsRole}
                            onChange={(e) => handleRoleChange(entry._id, e.target.value)}
                          >
                            <option value="admin">Admin</option>
                            <option value="normal">Normal</option>
                          </select>
                        ) : (
                          <span className={styles.roleStaticPill}>
                            {entry.wsRole === 'admin' ? 'Admin' : 'Normal'}
                          </span>
                        )
                      )}

                      {entry.wsRole !== 'guest' && (isSelf || isWsAdmin) && (
                        <button
                          type="button"
                          className={styles.controlPill}
                          onClick={() => handleRemoveOrLeave(entry._id, u.name)}
                        >
                          <LogOut size={14} aria-hidden="true" />
                          <span>{isSelf ? 'Leave' : 'Remove'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* WORKSPACE: SETTINGS */}
      {activeKey === 'settings' && (
        <section aria-label="Workspace settings">
          <h1 className={styles.pageTitle}>Workspace settings</h1>

          <div className={styles.panelBox}>
            {editingIdentity ? (
              <form
                className={styles.inviteForm}
                onSubmit={(e) => {
                  e.preventDefault();
                  patchWorkspace(
                    {
                      name: identityForm.name.trim(),
                      shortName: identityForm.shortName.trim() || undefined,
                      website: identityForm.website.trim(),
                      description: identityForm.description.trim(),
                    },
                    'Workspace details saved'
                  );
                }}
              >
                <div>
                  <label htmlFor="ws-set-name" className={styles.fieldLabel}>
                    Name*
                  </label>
                  <input
                    id="ws-set-name"
                    type="text"
                    className={styles.fieldControl}
                    value={identityForm.name}
                    onChange={(e) => setIdentityForm((f) => ({ ...f, name: e.target.value }))}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="ws-set-short" className={styles.fieldLabel}>
                    Short name
                  </label>
                  <input
                    id="ws-set-short"
                    type="text"
                    className={styles.fieldControl}
                    value={identityForm.shortName}
                    onChange={(e) =>
                      setIdentityForm((f) => ({ ...f, shortName: e.target.value }))
                    }
                  />
                </div>
                <div>
                  <label htmlFor="ws-set-web" className={styles.fieldLabel}>
                    Website (optional)
                  </label>
                  <input
                    id="ws-set-web"
                    type="url"
                    className={styles.fieldControl}
                    placeholder="https://example.com"
                    value={identityForm.website}
                    onChange={(e) =>
                      setIdentityForm((f) => ({ ...f, website: e.target.value }))
                    }
                  />
                </div>
                <div>
                  <label htmlFor="ws-set-desc" className={styles.fieldLabel}>
                    Description (optional)
                  </label>
                  <textarea
                    id="ws-set-desc"
                    className={styles.fieldTextarea}
                    rows={3}
                    value={identityForm.description}
                    onChange={(e) =>
                      setIdentityForm((f) => ({ ...f, description: e.target.value }))
                    }
                  />
                </div>
                <div className={styles.modalFooterBtns}>
                  <button
                    type="submit"
                    className={styles.primaryCta}
                    disabled={savingSetting || !identityForm.name.trim()}
                  >
                    {savingSetting ? 'Saving...' : 'Save'}
                  </button>
                  <button
                    type="button"
                    className={styles.controlPill}
                    onClick={() => setEditingIdentity(false)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <div className={styles.wsIdentitySummary}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <span className={styles.wsSummaryBadge} aria-hidden="true">
                    {(activeWorkspace?.name?.[0] || 'T').toUpperCase()}
                  </span>
                  <div>
                    <div className={styles.rowTitle}>{activeWorkspace?.name || 'TaskBoard Workspace'}</div>
                    <div className={styles.rowMeta}>
                      @{activeWorkspace?.shortName || 'taskboard_workspace'}
                      {activeWorkspace?.description ? ` · ${activeWorkspace.description}` : ''}
                    </div>
                  </div>
                </div>
                {isWsAdmin && (
                  <button
                    type="button"
                    className={styles.controlPill}
                    onClick={() => setEditingIdentity(true)}
                  >
                    <Pencil size={13} aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className={styles.settingBlockList}>
            {/* AI toggle */}
            <div className={styles.settingBlock}>
              <div className={styles.settingHeader}>
                <span className={styles.settingHeaderLeft}>
                  <Sparkles size={16} aria-hidden="true" />
                  <span>AI</span>
                </span>
                <label className={styles.toggleSwitch}>
                  <input
                    type="checkbox"
                    aria-label="Enable Workspace AI"
                    checked={wsSettings.aiEnabled !== false}
                    disabled={!isWsAdmin || savingSetting}
                    onChange={(e) =>
                      patchWorkspace({ settings: { aiEnabled: e.target.checked } })
                    }
                  />
                  <span className={styles.toggleSlider} />
                </label>
              </div>
              <p className={styles.settingDesc}>
                {wsSettings.aiEnabled !== false
                  ? 'AI assistance is activated for boards in this Workspace.'
                  : 'AI assistance is currently turned off for this Workspace.'}
              </p>
            </div>

            {/* Workspace visibility */}
            <div className={styles.settingBlock} data-setting-popover>
              <div className={styles.settingHeader}>
                <div>
                  <h2 className={styles.settingTitle}>Workspace visibility</h2>
                  <p className={styles.settingDesc}>
                    {activeWorkspace?.visibility === 'public' ? (
                      <>
                        <Globe size={13} style={{ verticalAlign: 'text-bottom', marginRight: 5 }} />
                        Public – This Workspace can be discovered by users with your link.
                      </>
                    ) : (
                      <>
                        <Lock size={13} style={{ verticalAlign: 'text-bottom', marginRight: 5 }} />
                        Private – This Workspace is private. Only Workspace members can see it.
                      </>
                    )}
                  </p>
                </div>
                {isWsAdmin && (
                  <button
                    type="button"
                    className={styles.controlPill}
                    onClick={() =>
                      setOpenSettingMenu((p) => (p === 'visibility' ? null : 'visibility'))
                    }
                  >
                    Change
                  </button>
                )}
              </div>

              {openSettingMenu === 'visibility' && (
                <div className={styles.settingPopover}>
                  <button
                    type="button"
                    className={`${styles.settingOption} ${
                      activeWorkspace?.visibility === 'private' ? styles.settingOptionActive : ''
                    }`}
                    onClick={() => patchWorkspace({ visibility: 'private' })}
                  >
                    <Lock size={14} aria-hidden="true" />
                    <div>
                      <div className={styles.rowTitle}>Private</div>
                      <div className={styles.rowMeta}>
                        Only people invited to this Workspace can access it.
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    className={`${styles.settingOption} ${
                      activeWorkspace?.visibility === 'public' ? styles.settingOptionActive : ''
                    }`}
                    onClick={() => patchWorkspace({ visibility: 'public' })}
                  >
                    <Globe size={14} aria-hidden="true" />
                    <div>
                      <div className={styles.rowTitle}>Public</div>
                      <div className={styles.rowMeta}>
                        Visible to anyone with the Workspace handle.
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>

            {/* Workspace membership restrictions */}
            <div className={styles.settingBlock} data-setting-popover>
              <div className={styles.settingHeader}>
                <div>
                  <h2 className={styles.settingTitle}>Workspace membership restrictions</h2>
                  <p className={styles.settingDesc}>
                    {wsSettings.membershipRestriction === 'domain' && wsSettings.allowedDomain
                      ? `Only @${wsSettings.allowedDomain} accounts can be added to this Workspace.`
                      : 'Anyone with a TaskBoard account can be added to this Workspace.'}
                  </p>
                </div>
                {isWsAdmin && (
                  <button
                    type="button"
                    className={styles.controlPill}
                    onClick={() =>
                      setOpenSettingMenu((p) => (p === 'membership' ? null : 'membership'))
                    }
                  >
                    Change
                  </button>
                )}
              </div>

              {openSettingMenu === 'membership' && (
                <div className={styles.settingPopover}>
                  <button
                    type="button"
                    className={`${styles.settingOption} ${
                      wsSettings.membershipRestriction !== 'domain' ? styles.settingOptionActive : ''
                    }`}
                    onClick={() =>
                      patchWorkspace({
                        settings: { membershipRestriction: 'any', allowedDomain: '' },
                      })
                    }
                  >
                    <div>
                      <div className={styles.rowTitle}>Anybody</div>
                      <div className={styles.rowMeta}>Allow any email domain to be invited.</div>
                    </div>
                  </button>
                  <div className={styles.domainRestrictBox}>
                    <div className={styles.rowTitle}>Only specific email domain</div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                      <input
                        type="text"
                        className={styles.fieldControl}
                        placeholder="company.com"
                        value={domainDraft}
                        onChange={(e) => setDomainDraft(e.target.value)}
                      />
                      <button
                        type="button"
                        className={styles.primaryCta}
                        disabled={!domainDraft.trim()}
                        onClick={() =>
                          patchWorkspace({
                            settings: {
                              membershipRestriction: 'domain',
                              allowedDomain: domainDraft.trim().replace(/^@/, ''),
                            },
                          })
                        }
                      >
                        Apply
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Board creation restrictions */}
            <div className={styles.settingBlock} data-setting-popover>
              <div className={styles.settingHeader}>
                <div>
                  <h2 className={styles.settingTitle}>Board creation restrictions</h2>
                  <p className={styles.settingDesc}>
                    {wsSettings.boardCreationRestriction === 'admin_only'
                      ? 'Only Workspace admins can create new boards in this Workspace.'
                      : 'Any Workspace member can create public, Workspace visible, or private boards.'}
                  </p>
                </div>
                {isWsAdmin && (
                  <button
                    type="button"
                    className={styles.controlPill}
                    onClick={() =>
                      setOpenSettingMenu((p) => (p === 'creation' ? null : 'creation'))
                    }
                  >
                    Change
                  </button>
                )}
              </div>

              {openSettingMenu === 'creation' && (
                <div className={styles.settingPopover}>
                  <button
                    type="button"
                    className={`${styles.settingOption} ${
                      wsSettings.boardCreationRestriction !== 'admin_only'
                        ? styles.settingOptionActive
                        : ''
                    }`}
                    onClick={() =>
                      patchWorkspace({ settings: { boardCreationRestriction: 'any_member' } })
                    }
                  >
                    <div>
                      <div className={styles.rowTitle}>Any Workspace member</div>
                      <div className={styles.rowMeta}>All Workspace members may create boards.</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    className={`${styles.settingOption} ${
                      wsSettings.boardCreationRestriction === 'admin_only'
                        ? styles.settingOptionActive
                        : ''
                    }`}
                    onClick={() =>
                      patchWorkspace({ settings: { boardCreationRestriction: 'admin_only' } })
                    }
                  >
                    <div>
                      <div className={styles.rowTitle}>Workspace admins only</div>
                      <div className={styles.rowMeta}>
                        Normal members are blocked from creating boards here.
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>

            {/* Board deletion restrictions */}
            <div className={styles.settingBlock} data-setting-popover>
              <div className={styles.settingHeader}>
                <div>
                  <h2 className={styles.settingTitle}>Board deletion restrictions</h2>
                  <p className={styles.settingDesc}>
                    {wsSettings.boardDeletionRestriction === 'admin_only'
                      ? 'Only Workspace admins can permanently delete boards.'
                      : 'Board owners can permanently delete boards in this Workspace.'}
                  </p>
                </div>
                {isWsAdmin && (
                  <button
                    type="button"
                    className={styles.controlPill}
                    onClick={() =>
                      setOpenSettingMenu((p) => (p === 'deletion' ? null : 'deletion'))
                    }
                  >
                    Change
                  </button>
                )}
              </div>

              {openSettingMenu === 'deletion' && (
                <div className={styles.settingPopover}>
                  <button
                    type="button"
                    className={`${styles.settingOption} ${
                      wsSettings.boardDeletionRestriction !== 'admin_only'
                        ? styles.settingOptionActive
                        : ''
                    }`}
                    onClick={() =>
                      patchWorkspace({ settings: { boardDeletionRestriction: 'any_member' } })
                    }
                  >
                    <div>
                      <div className={styles.rowTitle}>Any board owner</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    className={`${styles.settingOption} ${
                      wsSettings.boardDeletionRestriction === 'admin_only'
                        ? styles.settingOptionActive
                        : ''
                    }`}
                    onClick={() =>
                      patchWorkspace({ settings: { boardDeletionRestriction: 'admin_only' } })
                    }
                  >
                    <div>
                      <div className={styles.rowTitle}>Workspace admins only</div>
                    </div>
                  </button>
                </div>
              )}
            </div>

            {/* External guest sharing restrictions */}
            <div className={styles.settingBlock} data-setting-popover>
              <div className={styles.settingHeader}>
                <div>
                  <h2 className={styles.settingTitle}>Guest sharing restrictions</h2>
                  <p className={styles.settingDesc}>
                    {wsSettings.guestSharingRestriction === 'admin_only'
                      ? 'Only Workspace admins can invite external guests to boards in this Workspace.'
                      : 'Board members can invite external collaborators to boards in this Workspace.'}
                  </p>
                </div>
                {isWsAdmin && (
                  <button
                    type="button"
                    className={styles.controlPill}
                    onClick={() =>
                      setOpenSettingMenu((p) => (p === 'guests' ? null : 'guests'))
                    }
                  >
                    Change
                  </button>
                )}
              </div>

              {openSettingMenu === 'guests' && (
                <div className={styles.settingPopover}>
                  <button
                    type="button"
                    className={`${styles.settingOption} ${
                      wsSettings.guestSharingRestriction !== 'admin_only'
                        ? styles.settingOptionActive
                        : ''
                    }`}
                    onClick={() =>
                      patchWorkspace({ settings: { guestSharingRestriction: 'any' } })
                    }
                  >
                    <div>
                      <div className={styles.rowTitle}>Any board member</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    className={`${styles.settingOption} ${
                      wsSettings.guestSharingRestriction === 'admin_only'
                        ? styles.settingOptionActive
                        : ''
                    }`}
                    onClick={() =>
                      patchWorkspace({ settings: { guestSharingRestriction: 'admin_only' } })
                    }
                  >
                    <div>
                      <div className={styles.rowTitle}>Workspace admins only</div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className={styles.cardGrid} style={{ marginTop: 22 }}>
            <div className={styles.statCard}>
              <div className={styles.statLabel}>Active boards</div>
              <div className={styles.statValue}>{workspaceBoards.length}</div>
            </div>
            <div className={styles.statCard}>
              <div className={styles.statLabel}>Workspace members</div>
              <div className={styles.statValue}>{workspaceMembers.length}</div>
            </div>
            <div className={styles.statCard}>
              <div className={styles.statLabel}>Closed boards</div>
              <div className={styles.statValue}>{workspaceClosedBoards.length}</div>
            </div>
          </div>

          <div className={styles.panelBox}>
            <h2 className={styles.panelTitle}>
              <Archive size={16} aria-hidden="true" />
              <span>Closed boards ({workspaceClosedBoards.length})</span>
            </h2>
            {workspaceClosedBoards.length === 0 ? (
              <p className={styles.mutedText}>No closed boards in this workspace.</p>
            ) : (
              workspaceClosedBoards.map((b) => (
                <div key={b._id} className={styles.simpleRow}>
                  <div>
                    <div className={styles.rowTitle}>{b.title}</div>
                    <div className={styles.rowMeta}>Role: {b.myRole}</div>
                  </div>
                  <button
                    type="button"
                    className={styles.controlPill}
                    onClick={() => handleReopenBoard(b._id)}
                  >
                    Reopen board
                  </button>
                </div>
              ))
            )}
          </div>

          <div className={styles.panelBox}>
            <h2 className={styles.panelTitle}>
              <Zap size={16} aria-hidden="true" />
              <span>Board automations</span>
            </h2>
            {workspaceBoards.length === 0 ? (
              <p className={styles.mutedText}>Create a board first to configure rules.</p>
            ) : (
              workspaceBoards.map((b) => (
                <div key={b._id} className={styles.simpleRow}>
                  <span className={styles.rowTitle}>{b.title}</span>
                  <Link to={`/boards/${b._id}`} className={styles.controlPill}>
                    Open board
                  </Link>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* WORKSPACE: EXPORT */}
      {activeKey === 'export' && (
        <section aria-label="Workspace export">
          <h1 className={styles.pageTitle}>Export workspace data</h1>
          <p className={styles.sectionSubcopy}>
            Download a complete Excel workbook (.xlsx) of{' '}
            {activeWorkspace?.name || 'your Workspace'}, including active boards, lists, cards,
            checklists, and attachments.
          </p>

          <div className={styles.panelBox}>
            <div className={styles.simpleRow}>
              <div>
                <div className={styles.rowTitle}>Full Excel workbook (.xlsx)</div>
                <div className={styles.rowMeta}>
                  Includes {workspaceBoards.length} active board(s) and{' '}
                  {workspaceClosedBoards.length} closed board(s).
                </div>
              </div>
              <button
                type="button"
                className={styles.primaryCta}
                disabled={exporting || loading}
                onClick={handleExportWorkspace}
              >
                <Download size={15} aria-hidden="true" />
                <span>{exporting ? 'Preparing Excel...' : 'Download Excel'}</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Invite Workspace Member Modal */}
      {inviteOpen && (
        <div
          className={styles.modalBackdrop}
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setInviteOpen(false);
          }}
        >
          <div
            className={styles.modalDialog}
            role="dialog"
            aria-modal="true"
            aria-label="Invite Workspace members"
          >
            <div className={styles.modalHeader}>
              <h2 className={styles.modalTitle}>Invite to Workspace</h2>
              <button
                type="button"
                className={styles.modalClose}
                aria-label="Close invite modal"
                onClick={() => setInviteOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <form className={styles.inviteForm} onSubmit={handleInviteSubmit}>
              <div>
                <label htmlFor="ws-invite-email" className={styles.fieldLabel}>
                  Email address
                </label>
                <input
                  id="ws-invite-email"
                  type="email"
                  className={styles.fieldControl}
                  placeholder="name@company.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  required
                  autoFocus
                />
              </div>

              <div>
                <label htmlFor="ws-invite-role" className={styles.fieldLabel}>
                  Workspace role
                </label>
                <select
                  id="ws-invite-role"
                  className={styles.fieldControl}
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value)}
                >
                  <option value="normal">Normal member</option>
                  <option value="admin">Admin</option>
                </select>
              </div>

              {workspaceBoards.length > 0 && (
                <div>
                  <label htmlFor="ws-invite-board" className={styles.fieldLabel}>
                    Also grant access to board (optional)
                  </label>
                  <select
                    id="ws-invite-board"
                    className={styles.fieldControl}
                    value={inviteBoardId}
                    onChange={(e) => setInviteBoardId(e.target.value)}
                  >
                    <option value="">Workspace membership only</option>
                    {workspaceBoards.map((b) => (
                      <option key={b._id} value={b._id}>
                        {b.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className={styles.modalFooterBtns}>
                <button
                  type="submit"
                  className={styles.primaryCta}
                  disabled={!inviteEmail.trim() || inviting}
                >
                  {inviting ? 'Inviting...' : 'Send invite'}
                </button>
                <button
                  type="button"
                  className={styles.controlPill}
                  onClick={() => setInviteOpen(false)}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </ProfileShell>
  );
}
