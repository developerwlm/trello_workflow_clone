import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Archive,
  CheckCircle2,
  Clock,
  Columns3,
  ExternalLink,
  Globe,
  LayoutTemplate,
  Lock,
  Pencil,
  Plus,
  Search,
  Settings,
  Star,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import automationApi from '../api/automationApi';
import boardApi from '../api/boardApi';
import listApi from '../api/listApi';
import userApi from '../api/userApi';
import workspaceApi from '../api/workspaceApi';
import { getApiErrorMessage } from '../api/axios';
import BoardTile from '../components/BoardTile';
import CreateBoardPopover from '../components/CreateBoardPopover';
import CreateWorkspaceModal from '../components/CreateWorkspaceModal';
import Navbar from '../components/Navbar';
import Sidebar from '../components/Sidebar';
import SkylineBackdrop from '../components/SkylineBackdrop';
import { useToast } from '../context/ToastContext';
import useAuth from '../hooks/useAuth';
import { BOARD_TEMPLATES, formatRelativeTime, isSkylineTheme } from '../utils/boardThemes';
import { formatShortDueDate } from '../utils/cardHelpers';
import styles from './DashboardPage.module.css';

const TEMPLATE_CATEGORIES = [
  'Minimal & Light',
  'Software & CRM',
  'Project Management',
  'Personal & Study',
  'Design & Product',
];

function getBoardWorkspaceId(board) {
  if (!board?.workspace) return '';
  return typeof board.workspace === 'string' ? board.workspace : board.workspace._id || '';
}

export default function DashboardPage({ defaultTab = 'boards' }) {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [activeTab, setActiveTab] = useState(searchParams.get('tab') || defaultTab);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState(searchParams.get('ws') || '');
  const [searchQuery, setSearchQuery] = useState(searchParams.get('q') || '');
  const [boards, setBoards] = useState([]);
  const [archivedBoards, setArchivedBoards] = useState([]);
  const [workspaces, setWorkspaces] = useState([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [createWorkspaceId, setCreateWorkspaceId] = useState('');
  const [createWsModalOpen, setCreateWsModalOpen] = useState(false);

  const [closedModalOpen, setClosedModalOpen] = useState(false);
  const [closedBoardFilter, setClosedBoardFilter] = useState('all'); // 'all' | 'owned' | 'shared'
  const [showTemplatesBanner, setShowTemplatesBanner] = useState(true);
  const [templateCategory, setTemplateCategory] = useState('');
  const [templateSearch, setTemplateSearch] = useState('');
  const [creatingTemplateId, setCreatingTemplateId] = useState(null);

  // Workspace Boards sub-view state
  const [wsSortBy, setWsSortBy] = useState('recent_desc');
  const [wsVisibilityFilter, setWsVisibilityFilter] = useState('all');
  const [wsSearch, setWsSearch] = useState('');
  const [wsEditing, setWsEditing] = useState(false);
  const [wsForm, setWsForm] = useState({ name: '', shortName: '', website: '', description: '' });
  const [savingWs, setSavingWs] = useState(false);

  // Quick Workspace Invite modal
  const [inviteWsId, setInviteWsId] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('normal');
  const [inviting, setInviting] = useState(false);

  // Home feed state
  const [homeCards, setHomeCards] = useState([]);
  const [homeActivity, setHomeActivity] = useState([]);
  const [loadingHome, setLoadingHome] = useState(false);

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    const wsParam = searchParams.get('ws');
    setActiveTab(tabParam || defaultTab);
    if (wsParam) {
      setActiveWorkspaceId(wsParam);
    }
    const qParam = searchParams.get('q');
    if (qParam !== null) {
      setSearchQuery(qParam);
    }
  }, [defaultTab, searchParams]);

  function handleSelectTab(tab) {
    setWsEditing(false);
    setActiveTab(tab);
    const nextParams = new URLSearchParams(searchParams);
    if (tab === 'boards' && defaultTab === 'boards') {
      nextParams.delete('tab');
      nextParams.delete('ws');
    } else {
      nextParams.set('tab', tab);
      if (tab !== 'workspace_boards') {
        nextParams.delete('ws');
      }
    }
    if (defaultTab !== 'boards') {
      const qs = nextParams.toString();
      navigate(qs ? `/boards?${qs}` : '/boards');
    } else {
      setSearchParams(nextParams);
    }
  }

  function handleSelectWorkspaceBoards(wsId) {
    setActiveWorkspaceId(wsId);
    setWsEditing(false);
    setActiveTab('workspace_boards');
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('tab', 'workspace_boards');
    nextParams.set('ws', wsId);
    if (defaultTab !== 'boards') {
      navigate(`/boards?${nextParams.toString()}`);
    } else {
      setSearchParams(nextParams);
    }
  }

  const loadData = useCallback(async () => {
    try {
      const [activeList, closedList, wsList] = await Promise.all([
        boardApi.getBoards({ archived: 'false' }),
        boardApi.getBoards({ archived: 'true' }),
        workspaceApi.getWorkspaces(),
      ]);
      setBoards(activeList);
      setArchivedBoards(closedList);
      setWorkspaces(wsList);
      if (wsList.length > 0) {
        setActiveWorkspaceId((prev) =>
          prev && wsList.some((w) => w._id === prev) ? prev : wsList[0]._id
        );
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to load boards'));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (activeTab !== 'home') return;
    let active = true;
    setLoadingHome(true);
    Promise.all([
      userApi.getMyCards(),
      userApi.getMyActivity({ limit: 10 }),
    ])
      .then(([cardsRes, actRes]) => {
        if (!active) return;
        setHomeCards(cardsRes.cards || []);
        setHomeActivity(actRes.activities || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingHome(false);
      });
    return () => {
      active = false;
    };
  }, [activeTab]);

  useEffect(() => {
    if (!closedModalOpen && !inviteWsId) return undefined;
    function handleEsc(e) {
      if (e.key === 'Escape') {
        setClosedModalOpen(false);
        setInviteWsId('');
      }
    }
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [closedModalOpen, inviteWsId]);

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w._id === activeWorkspaceId) || workspaces[0] || null,
    [workspaces, activeWorkspaceId]
  );

  useEffect(() => {
    if (activeWorkspace && wsEditing) {
      setWsForm({
        name: activeWorkspace.name || '',
        shortName: activeWorkspace.shortName || '',
        website: activeWorkspace.website || '',
        description: activeWorkspace.description || '',
      });
    }
  }, [activeWorkspace, wsEditing]);

  const filteredClosedBoards = useMemo(() => {
    if (closedBoardFilter === 'owned') {
      return archivedBoards.filter((b) => b.myRole === 'owner');
    }
    if (closedBoardFilter === 'shared') {
      return archivedBoards.filter((b) => b.myRole !== 'owner');
    }
    return archivedBoards;
  }, [archivedBoards, closedBoardFilter]);

  const filteredBoards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return boards;
    return boards.filter((b) => b.title.toLowerCase().includes(q));
  }, [boards, searchQuery]);

  const starredBoards = useMemo(
    () => filteredBoards.filter((b) => b.isStarred),
    [filteredBoards]
  );

  const recentBoards = useMemo(
    () =>
      [...filteredBoards]
        .filter((b) => b.lastViewedAt)
        .sort((a, b) => new Date(b.lastViewedAt) - new Date(a.lastViewedAt))
        .slice(0, 4),
    [filteredBoards]
  );

  const visibleTemplates = useMemo(() => {
    return BOARD_TEMPLATES.filter((tpl) => {
      if (templateCategory && tpl.category !== templateCategory) return false;
      const q = templateSearch.trim().toLowerCase();
      if (q) {
        return (
          tpl.title.toLowerCase().includes(q) ||
          tpl.description.toLowerCase().includes(q) ||
          tpl.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [templateCategory, templateSearch]);

  function getBoardsForWorkspace(wsId, index) {
    return filteredBoards.filter((b) => {
      const bWsId = getBoardWorkspaceId(b);
      if (!bWsId) return index === 0 && b.myRole === 'owner';
      return bWsId === wsId;
    });
  }

  const guestWorkspaceGroups = useMemo(() => {
    const myWsIds = new Set(workspaces.map((w) => w._id));
    const groups = new Map();

    for (const board of filteredBoards) {
      const bWsId = getBoardWorkspaceId(board);
      const belongsToMyWs = bWsId ? myWsIds.has(bWsId) : board.myRole === 'owner';
      if (belongsToMyWs) continue;

      const groupKey = bWsId || 'shared_guest';
      if (!groups.has(groupKey)) {
        const wsName =
          typeof board.workspace === 'object' && board.workspace?.name
            ? board.workspace.name
            : 'Shared Workspace';
        const ownerSuffix = board.owner?.name ? ` · Shared by ${board.owner.name}` : '';
        groups.set(groupKey, {
          _id: groupKey,
          name: `${wsName}${ownerSuffix}`,
          badgeChar: (wsName?.[0] || 'G').toUpperCase(),
          boards: [],
        });
      }
      groups.get(groupKey).boards.push(board);
    }

    return Array.from(groups.values());
  }, [filteredBoards, workspaces]);

  const workspaceViewBoards = useMemo(() => {
    if (!activeWorkspace) return filteredBoards;
    const idx = workspaces.findIndex((w) => w._id === activeWorkspace._id);
    const list = getBoardsForWorkspace(activeWorkspace._id, idx === -1 ? 0 : idx).filter((b) => {
      if (wsVisibilityFilter !== 'all' && (b.visibility || 'workspace') !== wsVisibilityFilter) {
        return false;
      }
      const q = wsSearch.trim().toLowerCase();
      if (q && !b.title.toLowerCase().includes(q)) return false;
      return true;
    });

    const sorted = [...list];
    if (wsSortBy === 'alpha_asc') {
      sorted.sort((a, b) => a.title.localeCompare(b.title));
    } else if (wsSortBy === 'recent_asc') {
      sorted.sort((a, b) => new Date(a.updatedAt) - new Date(b.updatedAt));
    } else {
      sorted.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    }
    return sorted;
  }, [activeWorkspace, workspaces, filteredBoards, wsVisibilityFilter, wsSearch, wsSortBy]);

  async function handleToggleStar(boardId) {
    setBoards((prev) =>
      prev.map((b) => (b._id === boardId ? { ...b, isStarred: !b.isStarred } : b))
    );
    try {
      const res = await boardApi.toggleStarBoard(boardId);
      setBoards((prev) =>
        prev.map((b) => (b._id === boardId ? { ...b, isStarred: res.isStarred } : b))
      );
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not update star status'));
      loadData();
    }
  }

  async function handleUseTemplate(template) {
    if (creatingTemplateId) return;
    setCreatingTemplateId(template.id);
    try {
      const board = await boardApi.createBoard({
        title: template.title,
        background: template.background,
        visibility: 'workspace',
        ...(activeWorkspace?._id ? { workspaceId: activeWorkspace._id } : {}),
      });
      for (const listTitle of template.lists) {
        await listApi.createList({ boardId: board._id, title: listTitle });
      }
      if (template.id === 'crm-workflow') {
        await automationApi
          .createRule(board._id, {
            name: 'New To Do Card Automation',
            category: 'rule',
            enabled: true,
            trigger: { event: 'card_created_in_list', listName: 'To Do' },
            actions: [
              { type: 'add_label', payload: { color: 'blue', name: 'Backend' } },
              {
                type: 'set_due_date_days',
                payload: { days: 3, reminder: '1 Day before' },
              },
              {
                type: 'add_checklist',
                payload: {
                  title: 'Triage Checklist',
                  items: [
                    'Review acceptance criteria',
                    'Confirm assignee',
                    'Estimate effort',
                  ],
                },
              },
              {
                type: 'post_comment',
                payload: {
                  text: 'Automated triage applied on entry to To Do.',
                },
              },
            ],
          })
          .catch(() => {});
      }
      toast.success(`Created board "${board.title}" from template`);
      setBoards((prev) => [board, ...prev]);
      navigate(`/boards/${board._id}`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not create board from template'));
    } finally {
      setCreatingTemplateId(null);
    }
  }

  async function handleReopenBoard(boardId) {
    try {
      await boardApi.updateBoard(boardId, { isArchived: false });
      toast.success('Board reopened');
      loadData();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to reopen board'));
    }
  }

  async function handleDeleteClosedBoard(board) {
    try {
      await boardApi.deleteBoard(board._id);
      toast.success(`Permanently deleted "${board.title}"`);
      setArchivedBoards((prev) => prev.filter((item) => item._id !== board._id));
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to delete board'));
    }
  }

  async function handleSaveWorkspaceEdit(e) {
    e.preventDefault();
    if (!activeWorkspace || savingWs || !wsForm.name.trim()) return;
    setSavingWs(true);
    try {
      const updated = await workspaceApi.updateWorkspace(activeWorkspace._id, {
        name: wsForm.name.trim(),
        shortName: wsForm.shortName.trim() || undefined,
        website: wsForm.website.trim(),
        description: wsForm.description.trim(),
      });
      setWorkspaces((prev) => prev.map((w) => (w._id === updated._id ? updated : w)));
      setWsEditing(false);
      toast.success('Workspace details updated');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not update Workspace'));
    } finally {
      setSavingWs(false);
    }
  }

  async function handleQuickInviteSubmit(e) {
    e.preventDefault();
    if (!inviteWsId || !inviteEmail.trim() || inviting) return;
    setInviting(true);
    try {
      const updated = await workspaceApi.inviteMember(inviteWsId, {
        email: inviteEmail.trim(),
        role: inviteRole,
      });
      setWorkspaces((prev) => prev.map((w) => (w._id === updated._id ? updated : w)));
      toast.success(`Invited ${inviteEmail.trim()} to Workspace`);
      setInviteEmail('');
      setInviteWsId('');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not invite user'));
    } finally {
      setInviting(false);
    }
  }

  const renderWorkspaceList =
    workspaces.length > 0
      ? workspaces
      : [{ _id: 'default', name: 'TaskBoard Workspace', visibility: 'private' }];

  return (
    <div className={styles.shell}>
      <Navbar
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        workspaces={workspaces}
        onBoardCreated={(board) => setBoards((prev) => [board, ...prev])}
        onWorkspaceCreated={(ws) => {
          setWorkspaces((prev) => [...prev, ws]);
          handleSelectWorkspaceBoards(ws._id);
        }}
      />

      <div className={styles.workspaceBody}>
        <Sidebar
          activeTab={activeTab}
          activeWorkspaceId={activeWorkspace?._id || ''}
          workspaces={workspaces}
          onSelectTab={handleSelectTab}
          onSelectWorkspaceBoards={handleSelectWorkspaceBoards}
          userName={user?.name}
          archivedCount={archivedBoards.length}
          onOpenArchived={() => setClosedModalOpen(true)}
          onOpenMembers={(wsId) => navigate(`/workspace/members?ws=${wsId}`)}
          onQuickInvite={(wsId) => {
            setInviteWsId(wsId);
            setInviteEmail('');
            setInviteRole('normal');
          }}
          onOpenSettings={(wsId) => navigate(`/workspace/settings?ws=${wsId}`)}
          onOpenExport={(wsId) => navigate(`/workspace/export?ws=${wsId}`)}
          onCreateWorkspace={() => setCreateWsModalOpen(true)}
        />

        <main className={styles.main}>
          <div className={styles.mobileTabs}>
            <button
              type="button"
              className={`${styles.mobileTabBtn} ${activeTab === 'boards' ? styles.mobileTabBtnActive : ''}`}
              onClick={() => handleSelectTab('boards')}
            >
              Boards
            </button>
            <button
              type="button"
              className={`${styles.mobileTabBtn} ${activeTab === 'templates' ? styles.mobileTabBtnActive : ''}`}
              onClick={() => handleSelectTab('templates')}
            >
              Templates
            </button>
            <button
              type="button"
              className={`${styles.mobileTabBtn} ${activeTab === 'home' ? styles.mobileTabBtnActive : ''}`}
              onClick={() => handleSelectTab('home')}
            >
              Home
            </button>
            <button
              type="button"
              className={`${styles.mobileTabBtn} ${activeTab === 'workspace_boards' ? styles.mobileTabBtnActive : ''}`}
              onClick={() => handleSelectTab('workspace_boards')}
            >
              Workspace
            </button>
          </div>

          {loading ? (
            <div className={styles.emptyState}>Loading your boards...</div>
          ) : activeTab === 'home' ? (
            <section className={styles.homeLayout} aria-label="Home overview">
              <div className={styles.homeColumns}>
                <div className={styles.homePanel}>
                  <h1 className={styles.homePanelTitle}>
                    <CheckCircle2 size={18} aria-hidden="true" />
                    <span>Your Items</span>
                  </h1>
                  {loadingHome ? (
                    <p className={styles.mutedNote}>Loading assigned items...</p>
                  ) : homeCards.length === 0 ? (
                    <p className={styles.mutedNote}>
                      When you&apos;re added to a card or checklist item, it&apos;ll show up here.
                    </p>
                  ) : (
                    <div className={styles.homeItemList}>
                      {homeCards.slice(0, 6).map((card) => {
                        const bId = card.board?._id || card.board;
                        const items = card.checklist?.items || [];
                        const done = items.filter((i) => i.completed).length;
                        return (
                          <Link
                            key={card._id}
                            to={`/boards/${bId}?card=${card._id}`}
                            className={styles.homeItemCard}
                          >
                            <div className={styles.homeItemTitle}>{card.title}</div>
                            <div className={styles.homeItemMeta}>
                              <span>{card.board?.title}</span>
                              {card.dueDate && (
                                <span className={styles.homeDuePill}>
                                  Due {formatShortDueDate(card.dueDate)}
                                </span>
                              )}
                              {items.length > 0 && (
                                <span>
                                  Checklist {done}/{items.length}
                                </span>
                              )}
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className={styles.homePanel}>
                  <h2 className={styles.homePanelTitle}>
                    <Activity size={18} aria-hidden="true" />
                    <span>Stay on track and up to date</span>
                  </h2>
                  {loadingHome ? (
                    <p className={styles.mutedNote}>Loading workspace highlights...</p>
                  ) : homeActivity.length === 0 ? (
                    <p className={styles.mutedNote}>
                      Invite people to boards and cards, leave comments, add due dates, and
                      we&apos;ll show the most important activity here.
                    </p>
                  ) : (
                    <div className={styles.homeItemList}>
                      {homeActivity.slice(0, 6).map((act) => {
                        const bId = act.board?._id || act.board;
                        return (
                          <Link
                            key={act._id}
                            to={`/boards/${bId}`}
                            className={styles.homeItemCard}
                          >
                            <div className={styles.homeItemTitle}>{act.message}</div>
                            <div className={styles.homeItemMeta}>
                              <span>{act.board?.title || 'Board'}</span>
                              <span>{formatRelativeTime(act.createdAt)}</span>
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {recentBoards.length > 0 && (
                <section className={styles.section} style={{ marginTop: 26 }}>
                  <h2 className={styles.sectionHeader}>
                    <Clock size={17} aria-hidden="true" />
                    <span>Recently viewed boards</span>
                  </h2>
                  <div className={styles.boardGrid}>
                    {recentBoards.map((board) => (
                      <BoardTile
                        key={board._id}
                        board={board}
                        onToggleStar={handleToggleStar}
                      />
                    ))}
                  </div>
                </section>
              )}
            </section>
          ) : activeTab === 'templates' ? (
            <section className={styles.section} aria-label="Template gallery">
              <div className={styles.templateGalleryHead}>
                <div>
                  <h1 className={styles.templatePageTitle}>
                    <LayoutTemplate size={20} aria-hidden="true" />
                    <span>Template gallery</span>
                  </h1>
                  <p className={styles.templateSubtitle}>
                    Start a structured workflow immediately with preconfigured lists.
                  </p>
                </div>

                <div className={styles.templateSearchWrap}>
                  <Search size={14} className={styles.wsSearchIcon} aria-hidden="true" />
                  <input
                    type="search"
                    className={styles.wsSearchInput}
                    placeholder="Find template"
                    aria-label="Find template"
                    value={templateSearch}
                    onChange={(e) => setTemplateSearch(e.target.value)}
                  />
                </div>
              </div>

              <div className={styles.categoryPills} style={{ marginBottom: 18 }}>
                <button
                  type="button"
                  className={`${styles.categoryPill} ${!templateCategory ? styles.categoryPillActive : ''}`}
                  onClick={() => setTemplateCategory('')}
                >
                  All
                </button>
                {TEMPLATE_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`${styles.categoryPill} ${
                      templateCategory === cat ? styles.categoryPillActive : ''
                    }`}
                    onClick={() => setTemplateCategory(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className={styles.templateGrid}>
                {visibleTemplates.map((tpl) => (
                  <article key={tpl.id} className={styles.templateCard}>
                    <div className={styles.templateCover} style={{ background: tpl.background }}>
                      {isSkylineTheme(tpl.background) && <SkylineBackdrop compact />}
                      <span className={styles.templateCategoryTag}>{tpl.category}</span>
                    </div>
                    <div className={styles.templateBody}>
                      <h2 className={styles.templateCardTitle}>{tpl.title}</h2>
                      <p className={styles.templateCardDesc}>{tpl.description}</p>
                      <div className={styles.templateListPreview}>
                        {tpl.lists.join(' · ')}
                      </div>
                      <button
                        type="button"
                        className={styles.useTemplateBtn}
                        disabled={creatingTemplateId === tpl.id}
                        onClick={() => handleUseTemplate(tpl)}
                      >
                        {creatingTemplateId === tpl.id ? 'Creating...' : 'Use template'}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ) : activeTab === 'workspace_boards' && activeWorkspace ? (
            <section className={styles.section} aria-label="Workspace home and boards">
              <div className={styles.wsBannerCard}>
                {wsEditing ? (
                  <form className={styles.wsEditForm} onSubmit={handleSaveWorkspaceEdit}>
                    <p className={styles.wsRequiredNote}>
                      Required fields are marked with an asterisk*
                    </p>
                    <label className={styles.wsEditLabel} htmlFor="ws-inline-name">
                      Name*
                    </label>
                    <input
                      id="ws-inline-name"
                      type="text"
                      className={styles.wsEditInput}
                      value={wsForm.name}
                      onChange={(e) => setWsForm((f) => ({ ...f, name: e.target.value }))}
                      maxLength={100}
                      required
                    />
                    <label className={styles.wsEditLabel} htmlFor="ws-inline-short">
                      Short name*
                    </label>
                    <input
                      id="ws-inline-short"
                      type="text"
                      className={styles.wsEditInput}
                      value={wsForm.shortName}
                      onChange={(e) => setWsForm((f) => ({ ...f, shortName: e.target.value }))}
                      maxLength={60}
                    />
                    <label className={styles.wsEditLabel} htmlFor="ws-inline-site">
                      Website (optional)
                    </label>
                    <input
                      id="ws-inline-site"
                      type="url"
                      className={styles.wsEditInput}
                      placeholder="https://example.com"
                      value={wsForm.website}
                      onChange={(e) => setWsForm((f) => ({ ...f, website: e.target.value }))}
                      maxLength={300}
                    />
                    <label className={styles.wsEditLabel} htmlFor="ws-inline-desc">
                      Description (optional)
                    </label>
                    <textarea
                      id="ws-inline-desc"
                      className={styles.wsEditTextarea}
                      rows={3}
                      value={wsForm.description}
                      onChange={(e) => setWsForm((f) => ({ ...f, description: e.target.value }))}
                      maxLength={500}
                    />
                    <div className={styles.wsEditBtns}>
                      <button
                        type="submit"
                        className={styles.useTemplateBtn}
                        style={{ width: 'auto', padding: '0 16px' }}
                        disabled={savingWs || !wsForm.name.trim()}
                      >
                        {savingWs ? 'Saving...' : 'Save'}
                      </button>
                      <button
                        type="button"
                        className={styles.workspacePillBtn}
                        onClick={() => setWsEditing(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className={styles.wsBannerTop}>
                    <div className={styles.wsBannerIdentity}>
                      <span className={styles.wsBannerBadge} aria-hidden="true">
                        {(activeWorkspace.name?.[0] || 'T').toUpperCase()}
                      </span>
                      <div>
                        <div className={styles.wsBannerTitleRow}>
                          <h1 className={styles.wsBannerTitle}>{activeWorkspace.name}</h1>
                          {activeWorkspace.myRole === 'admin' && (
                            <button
                              type="button"
                              className={styles.wsEditIconBtn}
                              aria-label="Edit Workspace details"
                              title="Edit Workspace details"
                              onClick={() => {
                                setWsForm({
                                  name: activeWorkspace.name || '',
                                  shortName: activeWorkspace.shortName || '',
                                  website: activeWorkspace.website || '',
                                  description: activeWorkspace.description || '',
                                });
                                setWsEditing(true);
                              }}
                            >
                              <Pencil size={14} />
                            </button>
                          )}
                        </div>
                        <div className={styles.wsBannerMeta}>
                          <span className={styles.wsVisPill}>
                            {activeWorkspace.visibility === 'public' ? (
                              <Globe size={12} aria-hidden="true" />
                            ) : (
                              <Lock size={12} aria-hidden="true" />
                            )}
                            <span>
                              {activeWorkspace.visibility === 'public' ? 'Public' : 'Private'}
                            </span>
                          </span>
                          {activeWorkspace.shortName && (
                            <span className={styles.wsSlugMeta}>@{activeWorkspace.shortName}</span>
                          )}
                          {activeWorkspace.website && (
                            <a
                              href={activeWorkspace.website}
                              target="_blank"
                              rel="noreferrer"
                              className={styles.wsWebsiteLink}
                            >
                              {activeWorkspace.website}
                              <ExternalLink size={11} aria-hidden="true" />
                            </a>
                          )}
                        </div>
                        {activeWorkspace.description && (
                          <p className={styles.wsDescText}>{activeWorkspace.description}</p>
                        )}
                      </div>
                    </div>

                    <div className={styles.workspacePills}>
                      <button
                        type="button"
                        className={styles.workspacePillBtn}
                        onClick={() => navigate(`/workspace/members?ws=${activeWorkspace._id}`)}
                      >
                        <Users size={14} aria-hidden="true" />
                        <span>Members ({activeWorkspace.members?.length || 1})</span>
                      </button>
                      <button
                        type="button"
                        className={styles.workspacePillBtn}
                        onClick={() => navigate(`/workspace/settings?ws=${activeWorkspace._id}`)}
                      >
                        <Settings size={14} aria-hidden="true" />
                        <span>Settings</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className={styles.wsToolbar}>
                <div className={styles.wsToolbarGroup}>
                  <label className={styles.wsControlLabel} htmlFor="ws-sort-select">
                    Sort by
                  </label>
                  <select
                    id="ws-sort-select"
                    className={styles.categorySelect}
                    style={{ minWidth: 185 }}
                    value={wsSortBy}
                    onChange={(e) => setWsSortBy(e.target.value)}
                  >
                    <option value="recent_desc">Most recently active</option>
                    <option value="alpha_asc">Alphabetically A–Z</option>
                    <option value="recent_asc">Least recently active</option>
                  </select>
                </div>

                <div className={styles.wsToolbarGroup}>
                  <label className={styles.wsControlLabel} htmlFor="ws-vis-select">
                    Filter by
                  </label>
                  <select
                    id="ws-vis-select"
                    className={styles.categorySelect}
                    style={{ minWidth: 155 }}
                    value={wsVisibilityFilter}
                    onChange={(e) => setWsVisibilityFilter(e.target.value)}
                  >
                    <option value="all">All visibilities</option>
                    <option value="workspace">Workspace</option>
                    <option value="private">Private</option>
                    <option value="public">Public</option>
                  </select>
                </div>

                <div className={styles.wsToolbarSearch}>
                  <Search size={14} className={styles.wsSearchIcon} aria-hidden="true" />
                  <input
                    type="search"
                    className={styles.wsSearchInput}
                    placeholder="Search boards"
                    aria-label="Search workspace boards"
                    value={wsSearch}
                    onChange={(e) => setWsSearch(e.target.value)}
                  />
                </div>
              </div>

              <h2 className={styles.sectionHeader}>
                <Columns3 size={17} aria-hidden="true" />
                <span>Boards ({workspaceViewBoards.length})</span>
              </h2>
              <div className={styles.boardGrid}>
                {workspaceViewBoards.map((board) => (
                  <BoardTile
                    key={board._id}
                    board={board}
                    onToggleStar={handleToggleStar}
                  />
                ))}
                <button
                  type="button"
                  className={styles.createTile}
                  onClick={() => {
                    setCreateWorkspaceId(activeWorkspace._id);
                    setCreateOpen(true);
                  }}
                >
                  <Plus size={16} aria-hidden="true" />
                  <span>Create new board</span>
                </button>
              </div>
            </section>
          ) : (
            <>
              {showTemplatesBanner && (
                <section className={styles.templatesHero} aria-label="Most popular templates">
                  <div className={styles.templatesHeroTop}>
                    <div className={styles.templatesHeroContent}>
                      <h1 className={styles.templatesHeroTitle}>
                        <LayoutTemplate size={18} aria-hidden="true" />
                        <span>Most popular templates</span>
                      </h1>

                      <div className={styles.templatesFilterRow}>
                        <span className={styles.templatesHint}>
                          Get going faster with a template from the TaskBoard community or
                        </span>
                        <select
                          aria-label="Choose a template category"
                          className={styles.categorySelect}
                          value={templateCategory}
                          onChange={(e) => setTemplateCategory(e.target.value)}
                        >
                          <option value="">choose a category</option>
                          {TEMPLATE_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className={styles.inlineTemplatesGrid}>
                        {visibleTemplates.slice(0, 4).map((tpl) => (
                          <button
                            key={tpl.id}
                            type="button"
                            className={styles.inlineTemplateCard}
                            disabled={creatingTemplateId === tpl.id}
                            onClick={() => handleUseTemplate(tpl)}
                          >
                            <span
                              className={styles.inlineTemplateCover}
                              style={{ background: tpl.background }}
                            >
                              {isSkylineTheme(tpl.background) && <SkylineBackdrop compact />}
                            </span>
                            <span className={styles.inlineTemplateMeta}>
                              <span className={styles.inlineTemplateTitle}>{tpl.title}</span>
                              <span className={styles.inlineTemplateAction}>
                                {creatingTemplateId === tpl.id ? 'Creating...' : tpl.category}
                              </span>
                            </span>
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        className={styles.galleryLinkBtn}
                        onClick={() => handleSelectTab('templates')}
                      >
                        Browse the full template gallery
                      </button>
                    </div>

                    <button
                      type="button"
                      className={styles.dismissTemplatesBtn}
                      aria-label="Dismiss popular templates"
                      onClick={() => setShowTemplatesBanner(false)}
                    >
                      <X size={16} />
                    </button>
                  </div>
                </section>
              )}

              {starredBoards.length > 0 && (
                <section className={styles.section} aria-label="Starred boards">
                  <h2 className={styles.sectionHeader}>
                    <Star size={17} aria-hidden="true" />
                    <span>Starred boards</span>
                  </h2>
                  <div className={styles.boardGrid}>
                    {starredBoards.map((board) => (
                      <BoardTile
                        key={board._id}
                        board={board}
                        onToggleStar={handleToggleStar}
                      />
                    ))}
                  </div>
                </section>
              )}

              {recentBoards.length > 0 && (
                <section className={styles.section} aria-label="Recently viewed">
                  <h2 className={styles.sectionHeader}>
                    <Clock size={17} aria-hidden="true" />
                    <span>Recently viewed</span>
                  </h2>
                  <div className={styles.boardGrid}>
                    {recentBoards.map((board) => (
                      <BoardTile
                        key={board._id}
                        board={board}
                        onToggleStar={handleToggleStar}
                      />
                    ))}
                  </div>
                </section>
              )}

              <section className={styles.section} aria-label="Your workspaces">
                <h2 className={styles.workspacesCapsHeading}>YOUR WORKSPACES</h2>

                {renderWorkspaceList.map((ws, idx) => {
                  const wsBoards = getBoardsForWorkspace(ws._id, idx);
                  const wsInitial = (ws.name?.[0] || user?.name?.[0] || 'T').toUpperCase();

                  return (
                    <div key={ws._id} className={styles.wsBlock}>
                      <div className={styles.workspaceBar}>
                        <div className={styles.workspaceIdentity}>
                          <span className={styles.workspaceBadgeLg} aria-hidden="true">
                            {wsInitial}
                          </span>
                          <span className={styles.workspaceTitleLg}>{ws.name}</span>
                        </div>

                        <div className={styles.workspacePills}>
                          <button
                            type="button"
                            className={styles.workspacePillBtn}
                            onClick={() => handleSelectWorkspaceBoards(ws._id)}
                          >
                            <Columns3 size={14} aria-hidden="true" />
                            <span>Boards</span>
                          </button>
                          <button
                            type="button"
                            className={styles.workspacePillBtn}
                            onClick={() => navigate(`/workspace/members?ws=${ws._id}`)}
                          >
                            <Users size={14} aria-hidden="true" />
                            <span>Members</span>
                          </button>
                          <button
                            type="button"
                            className={styles.workspacePillBtn}
                            onClick={() => navigate(`/workspace/settings?ws=${ws._id}`)}
                          >
                            <Settings size={14} aria-hidden="true" />
                            <span>Settings</span>
                          </button>
                        </div>
                      </div>

                      <div className={styles.boardGrid}>
                        {wsBoards.map((board) => (
                          <BoardTile
                            key={board._id}
                            board={board}
                            onToggleStar={handleToggleStar}
                          />
                        ))}
                        <button
                          type="button"
                          className={styles.createTile}
                          onClick={() => {
                            setCreateWorkspaceId(ws._id === 'default' ? '' : ws._id);
                            setCreateOpen(true);
                          }}
                        >
                          <Plus size={16} aria-hidden="true" />
                          <span>Create new board</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </section>

              {guestWorkspaceGroups.length > 0 && (
                <section className={styles.section} aria-label="Guest workspaces">
                  <h2 className={styles.workspacesCapsHeading}>GUEST WORKSPACES</h2>

                  {guestWorkspaceGroups.map((group) => (
                    <div key={group._id} className={styles.wsBlock}>
                      <div className={styles.workspaceBar}>
                        <div className={styles.workspaceIdentity}>
                          <span className={styles.workspaceBadgeLg} aria-hidden="true">
                            {group.badgeChar}
                          </span>
                          <span className={styles.workspaceTitleLg}>{group.name}</span>
                        </div>
                      </div>

                      <div className={styles.boardGrid}>
                        {group.boards.map((board) => (
                          <BoardTile
                            key={board._id}
                            board={board}
                            onToggleStar={handleToggleStar}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </section>
              )}

              <section className={styles.section} aria-label="Closed boards">
                <button
                  type="button"
                  className={styles.closedBtn}
                  onClick={() => setClosedModalOpen(true)}
                >
                  View all closed boards{archivedBoards.length > 0 ? ` (${archivedBoards.length})` : ''}
                </button>
              </section>
            </>
          )}
        </main>
      </div>

      <CreateBoardPopover
        isOpen={createOpen}
        initialMode="create"
        workspaces={workspaces}
        defaultWorkspaceId={createWorkspaceId || activeWorkspace?._id || ''}
        onClose={() => setCreateOpen(false)}
        onCreated={(board) => setBoards((prev) => [board, ...prev])}
        onOpenCreateWorkspace={() => setCreateWsModalOpen(true)}
      />

      <CreateWorkspaceModal
        isOpen={createWsModalOpen}
        onClose={() => setCreateWsModalOpen(false)}
        onCreated={(ws) => {
          setWorkspaces((prev) => [...prev, ws]);
          handleSelectWorkspaceBoards(ws._id);
        }}
      />

      {inviteWsId && (
        <div
          className={styles.modalBackdrop}
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setInviteWsId('');
          }}
        >
          <div className={styles.modalDialog} style={{ maxWidth: 460 }} role="dialog" aria-modal="true" aria-label="Invite to Workspace">
            <div className={styles.modalHeader}>
              <h2 className={styles.modalTitle}>
                <UserPlus size={17} aria-hidden="true" />
                <span>Invite to Workspace</span>
              </h2>
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setInviteWsId('')}
                aria-label="Close invite dialog"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleQuickInviteSubmit} className={styles.wsEditForm}>
              <label htmlFor="quick-ws-email" className={styles.wsEditLabel}>
                Email address
              </label>
              <input
                id="quick-ws-email"
                type="email"
                className={styles.wsEditInput}
                placeholder="teammate@taskboard.dev"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                required
                autoFocus
              />
              <label htmlFor="quick-ws-role" className={styles.wsEditLabel}>
                Role
              </label>
              <select
                id="quick-ws-role"
                className={styles.wsEditInput}
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value)}
              >
                <option value="normal">Normal member</option>
                <option value="admin">Workspace admin</option>
              </select>
              <div className={styles.wsEditBtns}>
                <button
                  type="submit"
                  className={styles.useTemplateBtn}
                  style={{ width: 'auto', padding: '0 16px' }}
                  disabled={!inviteEmail.trim() || inviting}
                >
                  {inviting ? 'Sending...' : 'Send invite'}
                </button>
                <button
                  type="button"
                  className={styles.workspacePillBtn}
                  onClick={() => setInviteWsId('')}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {closedModalOpen && (
        <div
          className={styles.modalBackdrop}
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setClosedModalOpen(false);
          }}
        >
          <div className={styles.modalDialog} role="dialog" aria-modal="true" aria-label="Closed boards">
            <div className={styles.modalHeader}>
              <div className={styles.closedHeaderLeft}>
                <h2 className={styles.modalTitle}>
                  <Archive size={17} aria-hidden="true" />
                  <span>Closed boards</span>
                </h2>
                <select
                  aria-label="Filter closed boards"
                  className={styles.closedFilterSelect}
                  value={closedBoardFilter}
                  onChange={(e) => setClosedBoardFilter(e.target.value)}
                >
                  <option value="all">All boards</option>
                  <option value="owned">Personal / Owned</option>
                  <option value="shared">Shared Workspace</option>
                </select>
              </div>
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setClosedModalOpen(false)}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            {filteredClosedBoards.length === 0 ? (
              <div className={styles.closedEmptyBanner}>No boards have been closed</div>
            ) : (
              filteredClosedBoards.map((board) => (
                <div key={board._id} className={styles.closedRow}>
                  <div className={styles.closedBoardInfo}>
                    <span
                      className={styles.closedSwatch}
                      style={{ background: board.background || '#0079BF' }}
                      aria-hidden="true"
                    >
                      {isSkylineTheme(board.background) && <SkylineBackdrop compact />}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div className={styles.closedBoardTitle}>{board.title}</div>
                      <div className={styles.closedBoardMeta}>
                        {board.workspace?.name || 'TaskBoard Workspace'} &middot; Role: {board.myRole}
                      </div>
                    </div>
                  </div>
                  <div className={styles.closedActions}>
                    <button
                      type="button"
                      className={styles.reopenBtn}
                      onClick={() => handleReopenBoard(board._id)}
                    >
                      Reopen
                    </button>
                    {board.myRole === 'owner' && (
                      <button
                        type="button"
                        className={styles.deleteBtn}
                        onClick={() => handleDeleteClosedBoard(board)}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
