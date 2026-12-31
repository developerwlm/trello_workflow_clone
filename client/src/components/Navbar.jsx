import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  CreditCard,
  FlaskConical,
  Grip,
  HelpCircle,
  History,
  LogOut,
  MoreHorizontal,
  Search,
  Settings,
  ShieldCheck,
  UserCircle,
  X,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import boardApi from '../api/boardApi';
import userApi from '../api/userApi';
import workspaceApi from '../api/workspaceApi';
import { useNotifications } from '../context/NotificationContext';
import { clearPendingTheme, setPendingTheme, useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import useAuth from '../hooks/useAuth';
import { formatRelativeTime, getInitials, isSkylineTheme } from '../utils/boardThemes';
import CreateBoardPopover from './CreateBoardPopover';
import CreateWorkspaceModal from './CreateWorkspaceModal';
import SkylineBackdrop from './SkylineBackdrop';
import styles from './Navbar.module.css';

function TaskBoardLogoMark() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="5" height="11" rx="1.2" fill="currentColor" />
      <rect x="9" y="2" width="5" height="7.5" rx="1.2" fill="currentColor" />
    </svg>
  );
}

export default function Navbar({
  onCreateClick,
  searchValue,
  onSearchChange,
  onBoardCreated,
  onWorkspaceCreated,
  workspaces: propWorkspaces,
}) {
  const { user, setUser, logout } = useAuth();
  const { theme, themeOptions, setTheme } = useTheme();
  const shortcutsEnabled = user?.preferences?.keyboardShortcutsEnabled !== false;
  const {
    notifications,
    unreadCount,
    unreadOnly,
    setUnreadOnly,
    fetchNotifications,
    markAsRead,
    markAllRead,
  } = useNotifications();
  const toast = useToast();
  const navigate = useNavigate();

  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [boardsOpen, setBoardsOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [quickBoards, setQuickBoards] = useState([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [createMode, setCreateMode] = useState('menu');
  const [workspaceModalOpen, setWorkspaceModalOpen] = useState(false);
  const [localWorkspaces, setLocalWorkspaces] = useState([]);

  const [localSearch, setLocalSearch] = useState('');
  const effectiveSearch = typeof searchValue === 'string' ? searchValue : localSearch;
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchResults, setSearchResults] = useState({ boards: [], cards: [] });
  const [searching, setSearching] = useState(false);

  const searchRef = useRef(null);
  const mobileSearchRef = useRef(null);
  const centerRef = useRef(null);
  const rightRef = useRef(null);
  const leftRef = useRef(null);

  const workspacesList = propWorkspaces && propWorkspaces.length > 0 ? propWorkspaces : localWorkspaces;

  useEffect(() => {
    if (propWorkspaces && propWorkspaces.length > 0) return;
    if (!createOpen && !workspaceModalOpen) return;
    if (localWorkspaces.length > 0) return;
    let active = true;
    workspaceApi
      .getWorkspaces()
      .then((list) => {
        if (active) setLocalWorkspaces(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [propWorkspaces, createOpen, workspaceModalOpen, localWorkspaces.length]);

  useEffect(() => {
    if (!searchFocused) return undefined;
    const q = effectiveSearch.trim();
    if (!q) {
      setSearchResults({ boards: [], cards: [] });
      setSearching(false);
      return undefined;
    }

    let active = true;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await boardApi.search(q);
        if (active) {
          setSearchResults({ boards: res.boards || [], cards: res.cards || [] });
        }
      } catch {
        if (active) setSearchResults({ boards: [], cards: [] });
      } finally {
        if (active) setSearching(false);
      }
    }, 180);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [effectiveSearch, searchFocused]);

  useEffect(() => {
    function handleKeyDown(e) {
      const target = e.target;
      const isEditable =
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable;

      if (e.key === '/' && !isEditable && shortcutsEnabled) {
        e.preventDefault();
        if (window.innerWidth <= 767) {
          setMobileSearchOpen(true);
          setTimeout(() => mobileSearchRef.current?.focus(), 20);
        } else {
          searchRef.current?.focus();
          setSearchFocused(true);
        }
      }
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setNotifOpen(false);
        setHelpOpen(false);
        setBoardsOpen(false);
        setMobileSearchOpen(false);
        setSearchFocused(false);
      }
    }

    function handleClickOutside(e) {
      if (centerRef.current && !centerRef.current.contains(e.target)) {
        setSearchFocused(false);
      }
      if (rightRef.current && !rightRef.current.contains(e.target)) {
        setMenuOpen(false);
        setNotifOpen(false);
        setHelpOpen(false);
      }
      if (leftRef.current && !leftRef.current.contains(e.target)) {
        setBoardsOpen(false);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [shortcutsEnabled]);

  async function toggleBoardsMenu() {
    const nextState = !boardsOpen;
    setBoardsOpen(nextState);
    setMenuOpen(false);
    setNotifOpen(false);
    setHelpOpen(false);

    if (nextState) {
      try {
        const list = await boardApi.getBoards();
        setQuickBoards(list);
      } catch {
        setQuickBoards([]);
      }
    }
  }

  function handleToggleNotifications() {
    const nextState = !notifOpen;
    setNotifOpen(nextState);
    setMenuOpen(false);
    setHelpOpen(false);
    setBoardsOpen(false);
    if (nextState) {
      fetchNotifications(unreadOnly);
    }
  }

  async function handleNotificationClick(notif) {
    if (!notif.isRead) {
      await markAsRead(notif._id);
    }
    setNotifOpen(false);
    const boardId = notif.board?._id || notif.board;
    const cardId = notif.card?._id || notif.card;
    if (boardId) {
      navigate(cardId ? `/boards/${boardId}?card=${cardId}` : `/boards/${boardId}`);
    }
  }

  const profileBase = `/u/${user?.username || 'me'}`;

  async function handleSelectTheme(nextTheme) {
    setTheme(nextTheme);
    setPendingTheme(nextTheme);
    if (user) {
      try {
        const updated = await userApi.updatePreferences({ theme: nextTheme });
        clearPendingTheme();
        setUser(updated);
      } catch {
        // Keep local pending theme selection across reloads until backend sync succeeds
      }
    }
  }

  async function handleLogout() {
    await logout();
    toast.info('You have been logged out.');
    navigate('/login');
  }

  return (
    <>
      <header className={styles.navbar}>
        <div className={styles.leftGroup} ref={leftRef}>
          <button
            type="button"
            className={styles.switcherBtn}
            aria-label="Switch boards"
            aria-expanded={boardsOpen}
            onClick={toggleBoardsMenu}
            title="Switch boards"
          >
            <Grip size={16} aria-hidden="true" />
          </button>

          <Link to="/boards" className={styles.brandLink} aria-label="TaskBoard Home">
            <span className={styles.logoIcon} aria-hidden="true">
              <TaskBoardLogoMark />
            </span>
            <span className={styles.brandWordmark}>TaskBoard</span>
          </Link>

          {boardsOpen && (
            <div className={styles.boardsPopover} role="dialog" aria-label="Quick switch boards">
              <div className={styles.menuSectionTitle}>Your boards</div>
              {quickBoards.length === 0 ? (
                <div className={styles.emptyBoardsNote}>No active boards yet.</div>
              ) : (
                quickBoards.slice(0, 8).map((b) => (
                  <Link
                    key={b._id}
                    to={`/boards/${b._id}`}
                    className={styles.boardsPopoverItem}
                    onClick={() => setBoardsOpen(false)}
                  >
                    <span
                      className={styles.boardMiniSwatch}
                      style={{ background: b.background || '#0079BF' }}
                    >
                      {isSkylineTheme(b.background) && <SkylineBackdrop compact />}
                    </span>
                    <span className={styles.boardItemTitle}>{b.title}</span>
                  </Link>
                ))
              )}
              <div className={styles.popoverFooter}>
                <Link
                  to="/boards"
                  className={styles.menuItem}
                  onClick={() => setBoardsOpen(false)}
                >
                  View all boards
                </Link>
              </div>
            </div>
          )}
        </div>

        <div className={styles.centerGroup} ref={centerRef}>
          <div className={styles.searchWrap}>
            <Search size={14} className={styles.searchIcon} aria-hidden="true" />
            <input
              ref={searchRef}
              type="search"
              className={styles.searchInput}
              placeholder="Search"
              aria-label="Search boards and cards"
              value={effectiveSearch}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => {
                const val = e.target.value;
                setLocalSearch(val);
                if (onSearchChange) {
                  onSearchChange(val);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  setSearchFocused(false);
                  if (!onSearchChange) {
                    navigate(`/boards?q=${encodeURIComponent(e.currentTarget.value)}`);
                  }
                }
              }}
            />

            {searchFocused && effectiveSearch.trim().length > 0 && (
              <div className={styles.searchDropdown} role="dialog" aria-label="Search results">
                {searching ? (
                  <div className={styles.searchEmptyNote}>Searching boards and cards...</div>
                ) : searchResults.boards.length === 0 && searchResults.cards.length === 0 ? (
                  <div className={styles.searchEmptyNote}>
                    No boards or cards matching &ldquo;{effectiveSearch.trim()}&rdquo;
                  </div>
                ) : (
                  <>
                    {searchResults.boards.length > 0 && (
                      <div className={styles.searchSection}>
                        <div className={styles.searchSectionHeading}>BOARDS</div>
                        {searchResults.boards.map((b) => (
                          <Link
                            key={b._id}
                            to={`/boards/${b._id}`}
                            className={styles.searchResultRow}
                            onClick={() => setSearchFocused(false)}
                          >
                            <span
                              className={styles.boardMiniSwatch}
                              style={{ background: b.background || '#0079BF' }}
                            >
                              {isSkylineTheme(b.background) && <SkylineBackdrop compact />}
                            </span>
                            <span className={styles.searchResultText}>
                              <span className={styles.searchResultTitle}>{b.title}</span>
                              <span className={styles.searchResultSub}>
                                {b.workspace?.name || 'TaskBoard Workspace'}
                              </span>
                            </span>
                          </Link>
                        ))}
                      </div>
                    )}

                    {searchResults.cards.length > 0 && (
                      <div className={styles.searchSection}>
                        <div className={styles.searchSectionHeading}>CARDS</div>
                        {searchResults.cards.map((c) => {
                          const bId = c.board?._id || c.board;
                          return (
                            <Link
                              key={c._id}
                              to={`/boards/${bId}?card=${c._id}`}
                              className={styles.searchResultRow}
                              onClick={() => setSearchFocused(false)}
                            >
                              <CreditCard size={15} className={styles.searchCardIcon} aria-hidden="true" />
                              <span className={styles.searchResultText}>
                                <span className={styles.searchResultTitle}>{c.title}</span>
                                <span className={styles.searchResultSub}>
                                  {c.board?.title} {c.list?.title ? `· in ${c.list.title}` : ''}
                                </span>
                              </span>
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}

                <div className={styles.searchDropdownFooter}>
                  <button
                    type="button"
                    className={styles.searchFooterBtn}
                    onClick={() => {
                      setSearchFocused(false);
                      navigate(`/boards?q=${encodeURIComponent(effectiveSearch.trim())}`);
                    }}
                  >
                    <Search size={13} aria-hidden="true" />
                    <span>Filter all boards for &ldquo;{effectiveSearch.trim()}&rdquo;</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            className={styles.mobileSearchBtn}
            aria-label="Search"
            aria-expanded={mobileSearchOpen}
            onClick={() => {
              setMobileSearchOpen((prev) => !prev);
              setTimeout(() => mobileSearchRef.current?.focus(), 20);
            }}
          >
            <Search size={17} />
          </button>

          <button
            type="button"
            className={styles.createBtn}
            onClick={() => {
              setBoardsOpen(false);
              setMenuOpen(false);
              setNotifOpen(false);
              setHelpOpen(false);
              if (onCreateClick) {
                onCreateClick();
              } else {
                setCreateMode('menu');
                setCreateOpen(true);
              }
            }}
          >
            Create
          </button>
        </div>

        <div className={styles.rightGroup} ref={rightRef}>
          <button
            type="button"
            className={styles.iconBtn}
            aria-label={`Notifications (${unreadCount} unread)`}
            aria-expanded={notifOpen}
            onClick={handleToggleNotifications}
            title="Notifications"
          >
            <Bell size={16} />
            {unreadCount > 0 && (
              <span className={styles.notifBadge}>
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          <button
            type="button"
            className={`${styles.iconBtn} ${styles.hideMobile}`}
            aria-label="Keyboard shortcuts and help"
            aria-expanded={helpOpen}
            onClick={() => {
              setHelpOpen((prev) => !prev);
              setNotifOpen(false);
              setMenuOpen(false);
              setBoardsOpen(false);
            }}
            title="Shortcuts"
          >
            <HelpCircle size={16} />
          </button>

          <button
            type="button"
            className={`${styles.avatarBtn} ${styles.hideMobile}`}
            aria-label="Account menu"
            aria-expanded={menuOpen}
            onClick={() => {
              setMenuOpen((prev) => !prev);
              setNotifOpen(false);
              setHelpOpen(false);
              setBoardsOpen(false);
            }}
          >
            {user?.avatarUrl ? (
              <img src={user.avatarUrl} alt={user.name} className={styles.avatarImg} />
            ) : (
              getInitials(user?.name)
            )}
          </button>

          <button
            type="button"
            className={styles.mobileMoreBtn}
            aria-label="Account and options"
            aria-expanded={menuOpen}
            onClick={() => {
              setMenuOpen((prev) => !prev);
              setNotifOpen(false);
              setHelpOpen(false);
              setBoardsOpen(false);
            }}
          >
            <MoreHorizontal size={18} />
          </button>

          {helpOpen && (
            <div className={styles.helpPopover} role="dialog" aria-label="Keyboard shortcuts">
              <div className={styles.menuSectionTitle}>Keyboard shortcuts</div>
              <div className={styles.shortcutList}>
                <div className={styles.shortcutRow}>
                  <span>Focus search</span>
                  <kbd className={styles.kbd}>/</kbd>
                </div>
                <div className={styles.shortcutRow}>
                  <span>Toggle board filters</span>
                  <kbd className={styles.kbd}>F</kbd>
                </div>
                <div className={styles.shortcutRow}>
                  <span>Cards assigned to me</span>
                  <kbd className={styles.kbd}>Q</kbd>
                </div>
                <div className={styles.shortcutRow}>
                  <span>Close open popover</span>
                  <kbd className={styles.kbd}>Esc</kbd>
                </div>
              </div>
            </div>
          )}

          {notifOpen && (
            <div className={styles.notifPopover} role="dialog" aria-label="Notifications">
              <div className={styles.notifHeader}>
                <h2 className={styles.notifTitle}>Notifications</h2>
                <div className={styles.notifControls}>
                  <label className={styles.notifToggleLabel}>
                    <input
                      type="checkbox"
                      checked={unreadOnly}
                      onChange={(e) => setUnreadOnly(e.target.checked)}
                    />
                    <span>Only show unread</span>
                  </label>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      className={styles.notifMarkAllBtn}
                      onClick={markAllRead}
                    >
                      Mark all read
                    </button>
                  )}
                </div>
              </div>

              <div className={styles.notifList}>
                {notifications.length === 0 ? (
                  <div className={styles.notifEmpty}>
                    {unreadOnly ? 'No unread notifications' : 'No notifications yet'}
                  </div>
                ) : (
                  notifications.map((notif) => (
                    <button
                      key={notif._id}
                      type="button"
                      className={`${styles.notifItem} ${!notif.isRead ? styles.notifUnread : ''}`}
                      onClick={() => handleNotificationClick(notif)}
                    >
                      {!notif.isRead && <span className={styles.notifDot} aria-hidden="true" />}
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className={styles.notifMsg}>{notif.message}</div>
                        <div className={styles.notifMeta}>
                          {notif.board?.title ? `${notif.board.title} • ` : ''}
                          {formatRelativeTime(notif.createdAt)}
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          {menuOpen && (
            <div className={styles.menuPopover} role="menu" aria-label="Profile menu">
              <div className={styles.menuSectionTitle}>Account</div>
              <div className={styles.accountRow}>
                <div className={styles.accountAvatar}>
                  {user?.avatarUrl ? (
                    <img src={user.avatarUrl} alt={user.name} className={styles.avatarImg} />
                  ) : (
                    getInitials(user?.name)
                  )}
                </div>
                <div className={styles.accountInfo}>
                  <div className={styles.accountName}>{user?.name}</div>
                  <div className={styles.accountEmail}>{user?.email}</div>
                </div>
              </div>

              <div className={styles.menuSectionTitle} style={{ marginTop: 4 }}>
                TaskBoard
              </div>

              <Link
                to={`${profileBase}/profile`}
                role="menuitem"
                className={styles.menuItem}
                onClick={() => setMenuOpen(false)}
              >
                <UserCircle size={15} aria-hidden="true" />
                <span>Profile and visibility</span>
              </Link>

              <Link
                to={`${profileBase}/activity`}
                role="menuitem"
                className={styles.menuItem}
                onClick={() => setMenuOpen(false)}
              >
                <History size={15} aria-hidden="true" />
                <span>Activity</span>
              </Link>

              <Link
                to={`${profileBase}/cards`}
                role="menuitem"
                className={styles.menuItem}
                onClick={() => setMenuOpen(false)}
              >
                <CreditCard size={15} aria-hidden="true" />
                <span>Cards</span>
              </Link>

              <Link
                to={`${profileBase}/account`}
                role="menuitem"
                className={styles.menuItem}
                onClick={() => setMenuOpen(false)}
              >
                <Settings size={15} aria-hidden="true" />
                <span>Settings</span>
              </Link>

              <Link
                to={`${profileBase}/labs`}
                role="menuitem"
                className={styles.menuItem}
                style={{ justifyContent: 'space-between' }}
                onClick={() => setMenuOpen(false)}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <FlaskConical size={15} aria-hidden="true" />
                  <span>Labs</span>
                </span>
                <span className={styles.labsBadge}>Labs</span>
              </Link>

              {user?.securityRole === 'security_admin' && (
                <Link
                  to="/security"
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={() => setMenuOpen(false)}
                >
                  <ShieldCheck size={15} aria-hidden="true" />
                  <span>Security Console</span>
                </Link>
              )}

              <div style={{ borderTop: '1px solid var(--tb-border)', margin: '4px 0' }} />

              <div className={styles.themeMenuBlock} role="group" aria-label="Theme template">
                <div className={styles.themeMenuLabel}>Theme template</div>
                <div className={styles.themeChipGrid}>
                  {themeOptions.map((opt) => {
                    const active = theme === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        className={`${styles.themeChip} ${active ? styles.themeChipActive : ''}`}
                        onClick={() => handleSelectTheme(opt.id)}
                      >
                        <span
                          className={styles.themeChipSwatch}
                          style={{ background: opt.swatch }}
                          aria-hidden="true"
                        />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                role="menuitem"
                className={styles.menuItem}
                onClick={handleLogout}
              >
                <LogOut size={15} aria-hidden="true" />
                <span>Log out</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {mobileSearchOpen && (
        <div className={styles.mobileSearchDrawer}>
          <div className={styles.mobileSearchInner}>
            <Search size={15} className={styles.searchIcon} aria-hidden="true" />
            <input
              ref={mobileSearchRef}
              type="search"
              className={styles.searchInput}
              placeholder="Search boards and cards..."
              aria-label="Search boards and cards"
              value={effectiveSearch}
              onChange={(e) => {
                const val = e.target.value;
                setLocalSearch(val);
                if (onSearchChange) {
                  onSearchChange(val);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !onSearchChange) {
                  navigate(`/boards?q=${encodeURIComponent(e.currentTarget.value)}`);
                  setMobileSearchOpen(false);
                }
              }}
            />
            <button
              type="button"
              className={styles.mobileSearchClose}
              aria-label="Close search"
              onClick={() => setMobileSearchOpen(false)}
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      <CreateBoardPopover
        isOpen={createOpen}
        initialMode={createMode}
        workspaces={workspacesList}
        onClose={() => setCreateOpen(false)}
        onCreated={onBoardCreated}
        onOpenCreateWorkspace={() => setWorkspaceModalOpen(true)}
      />

      <CreateWorkspaceModal
        isOpen={workspaceModalOpen}
        onClose={() => setWorkspaceModalOpen(false)}
        onCreated={(ws) => {
          setLocalWorkspaces((prev) => [...prev, ws]);
          if (onWorkspaceCreated) onWorkspaceCreated(ws);
        }}
      />
    </>
  );
}
