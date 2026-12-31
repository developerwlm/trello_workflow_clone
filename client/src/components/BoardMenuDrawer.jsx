import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Archive,
  ArrowLeft,
  Check,
  Info,
  Palette,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import boardApi from '../api/boardApi';
import cardApi from '../api/cardApi';
import listApi from '../api/listApi';
import { getApiErrorMessage } from '../api/axios';
import { useToast } from '../context/ToastContext';
import {
  BOARD_BACKGROUNDS,
  formatRelativeTime,
  isLightBoardBackground,
  isSkylineTheme,
} from '../utils/boardThemes';
import SkylineBackdrop from './SkylineBackdrop';
import styles from './BoardMenuDrawer.module.css';

export default function BoardMenuDrawer({
  isOpen,
  board,
  onClose,
  onChangeBackground,
  onOpenAutomation,
  onArchiveBoard,
  onDeleteBoard,
  onListRestored,
  onCardRestored,
}) {
  const [view, setView] = useState('main');
  const [activities, setActivities] = useState([]);
  const [archivedLists, setArchivedLists] = useState([]);
  const [archivedCards, setArchivedCards] = useState([]);
  const [archivedTab, setArchivedTab] = useState('cards');
  const [loadingSub, setLoadingSub] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const onCloseRef = useRef(onClose);
  const wasOpenRef = useRef(false);
  onCloseRef.current = onClose;
  const toast = useToast();

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return undefined;
    }
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      setView('main');
      setConfirmDelete(false);
    }

    function handleKeyDown(e) {
      if (e.key === 'Escape') onCloseRef.current();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !board?._id) return;

    if (view === 'activity') {
      setLoadingSub(true);
      boardApi
        .getBoardActivities(board._id)
        .then(setActivities)
        .catch((err) => toast.error(getApiErrorMessage(err, 'Could not load activity')))
        .finally(() => setLoadingSub(false));
    }

    if (view === 'archived') {
      setLoadingSub(true);
      Promise.all([
        listApi.getBoardLists(board._id, { archived: 'true' }),
        cardApi.getBoardCards(board._id, { archived: 'true' }),
      ])
        .then(([listsData, cardsData]) => {
          setArchivedLists(listsData);
          setArchivedCards(cardsData);
        })
        .catch((err) => toast.error(getApiErrorMessage(err, 'Could not load archived items')))
        .finally(() => setLoadingSub(false));
    }
  }, [isOpen, view, board?._id, toast]);

  if (!isOpen || !board) return null;

  const isOwner = board.myRole === 'owner';

  async function handleRestoreList(listId) {
    try {
      const restored = await listApi.updateList(listId, { isArchived: false });
      setArchivedLists((prev) => prev.filter((l) => l._id !== listId));
      onListRestored(restored);
      toast.success(`Restored list "${restored.title}"`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not restore list'));
    }
  }

  async function handleDeleteList(list) {
    try {
      await listApi.deleteList(list._id);
      setArchivedLists((prev) => prev.filter((l) => l._id !== list._id));
      toast.info(`Deleted list "${list.title}"`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not delete list'));
    }
  }

  async function handleRestoreCard(cardId) {
    try {
      const restored = await cardApi.updateCard(cardId, { isArchived: false });
      setArchivedCards((prev) => prev.filter((c) => c._id !== cardId));
      if (onCardRestored) onCardRestored(restored);
      toast.success(`Restored "${restored.title}"`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not restore card'));
    }
  }

  async function handleDeleteCard(card) {
    try {
      await cardApi.deleteCard(card._id);
      setArchivedCards((prev) => prev.filter((c) => c._id !== card._id));
      toast.info(`Deleted card "${card.title}"`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not delete card'));
    }
  }

  const titles = {
    main: 'Menu',
    about: 'About this board',
    background: 'Change background',
    archived: 'Archived items',
    activity: 'Activity',
  };

  return (
    <div
      className={styles.drawerBackdrop}
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className={styles.drawer} aria-label="Board menu">
        <div className={styles.header}>
          <div className={styles.headerLeft}>
            {view !== 'main' && (
              <button
                type="button"
                className={styles.iconBtn}
                onClick={() => setView('main')}
                aria-label="Back to menu"
              >
                <ArrowLeft size={16} />
              </button>
            )}
            <h2 className={styles.title}>{titles[view]}</h2>
          </div>

          <button
            type="button"
            className={styles.iconBtn}
            onClick={onClose}
            aria-label="Close menu"
          >
            <X size={16} />
          </button>
        </div>

        <div className={styles.body}>
          {view === 'main' && (
            <div className={styles.menuList}>
              <button type="button" className={styles.menuItem} onClick={() => setView('about')}>
                <Info size={16} aria-hidden="true" />
                <span>About this board</span>
              </button>
              <button
                type="button"
                className={styles.menuItem}
                onClick={() => setView('background')}
              >
                <Palette size={16} aria-hidden="true" />
                <span>Change background</span>
              </button>
              <button
                type="button"
                className={styles.menuItem}
                onClick={() => setView('archived')}
              >
                <Archive size={16} aria-hidden="true" />
                <span>Archived items</span>
              </button>
              <button
                type="button"
                className={styles.menuItem}
                onClick={() => setView('activity')}
              >
                <Activity size={16} aria-hidden="true" />
                <span>Activity</span>
              </button>
              {onOpenAutomation && (
                <button
                  type="button"
                  className={styles.menuItem}
                  onClick={() => {
                    onClose();
                    onOpenAutomation();
                  }}
                >
                  <Zap size={16} aria-hidden="true" />
                  <span>Automation</span>
                </button>
              )}

              <div className={styles.divider} />

              <button type="button" className={styles.menuItem} onClick={onArchiveBoard}>
                <Archive size={16} aria-hidden="true" />
                <span>Close board</span>
              </button>

              {isOwner && (
                <>
                  <button
                    type="button"
                    className={`${styles.menuItem} ${styles.menuItemDanger}`}
                    onClick={() => setConfirmDelete((prev) => !prev)}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                    <span>Delete board permanently</span>
                  </button>

                  {confirmDelete && (
                    <div className={styles.confirmBox}>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>
                        Delete &ldquo;{board.title}&rdquo; permanently? All lists and data will be
                        removed.
                      </div>
                      <div className={styles.confirmActions}>
                        <button
                          type="button"
                          className={styles.dangerBtn}
                          onClick={onDeleteBoard}
                        >
                          Delete forever
                        </button>
                        <button
                          type="button"
                          className={styles.smallBtn}
                          onClick={() => setConfirmDelete(false)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {view === 'about' && (
            <div>
              <div style={{ fontWeight: 700, marginBottom: 6 }}>Board Owners</div>
              <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--tb-text-subtle)' }}>
                {(board.members || [])
                  .filter((m) => m.role === 'owner')
                  .map((m) => m.user?.name)
                  .filter(Boolean)
                  .join(', ') || 'Owner'}
              </p>
              <div style={{ fontWeight: 700, marginBottom: 6 }}>
                Members ({(board.members || []).length})
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--tb-text-subtle)' }}>
                {(board.members || []).map((m) => (
                  <li key={m.user?._id}>
                    {m.user?.name} ({m.role})
                  </li>
                ))}
              </ul>
            </div>
          )}

          {view === 'background' && (
            <div className={styles.swatchGrid}>
              {BOARD_BACKGROUNDS.map((bg) => {
                const selected = bg.value === board.background;
                return (
                  <button
                    key={bg.id}
                    type="button"
                    aria-label={bg.label}
                    className={`${styles.swatch} ${selected ? styles.swatchSelected : ''}`}
                    style={{ background: bg.value }}
                    onClick={() => onChangeBackground(bg.value)}
                  >
                    {isSkylineTheme(bg.value) && <SkylineBackdrop compact />}
                    {selected && (
                      <Check
                        size={16}
                        strokeWidth={3}
                        color={isLightBoardBackground(bg.value) ? '#172B4D' : '#FFFFFF'}
                        style={{ position: 'relative', zIndex: 2 }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {view === 'archived' && (
            <div>
              <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
                <button
                  type="button"
                  className={styles.smallBtn}
                  style={
                    archivedTab === 'cards'
                      ? { background: 'var(--tb-action-blue)', color: 'var(--tb-text-inverse)' }
                      : undefined
                  }
                  onClick={() => setArchivedTab('cards')}
                >
                  Cards ({archivedCards.length})
                </button>
                <button
                  type="button"
                  className={styles.smallBtn}
                  style={
                    archivedTab === 'lists'
                      ? { background: 'var(--tb-action-blue)', color: 'var(--tb-text-inverse)' }
                      : undefined
                  }
                  onClick={() => setArchivedTab('lists')}
                >
                  Lists ({archivedLists.length})
                </button>
              </div>

              {loadingSub ? (
                <p style={{ color: 'var(--tb-text-muted)' }}>Loading archived items...</p>
              ) : archivedTab === 'cards' ? (
                archivedCards.length === 0 ? (
                  <p style={{ color: 'var(--tb-text-muted)' }}>No archived cards</p>
                ) : (
                  archivedCards.map((card) => (
                    <div key={card._id} className={styles.archivedItem}>
                      <span style={{ fontWeight: 600, fontSize: 13, wordBreak: 'break-word' }}>
                        {card.title}
                      </span>
                      <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                        <button
                          type="button"
                          className={styles.smallBtn}
                          onClick={() => handleRestoreCard(card._id)}
                        >
                          Send to board
                        </button>
                        <button
                          type="button"
                          className={styles.smallBtn}
                          style={{ color: 'var(--tb-danger)' }}
                          onClick={() => handleDeleteCard(card)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))
                )
              ) : archivedLists.length === 0 ? (
                <p style={{ color: 'var(--tb-text-muted)' }}>No archived lists</p>
              ) : (
                archivedLists.map((list) => (
                  <div key={list._id} className={styles.archivedItem}>
                    <span style={{ fontWeight: 600, fontSize: 14 }}>{list.title}</span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className={styles.smallBtn}
                        onClick={() => handleRestoreList(list._id)}
                      >
                        Send to board
                      </button>
                      <button
                        type="button"
                        className={styles.smallBtn}
                        style={{ color: 'var(--tb-danger)' }}
                        onClick={() => handleDeleteList(list)}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {view === 'activity' && (
            <div>
              {loadingSub ? (
                <p style={{ color: 'var(--tb-text-muted)' }}>Loading activity...</p>
              ) : activities.length === 0 ? (
                <p style={{ color: 'var(--tb-text-muted)' }}>No activity recorded yet.</p>
              ) : (
                activities.map((item) => (
                  <div key={item._id} className={styles.activityRow}>
                    <div>{item.message}</div>
                    <div className={styles.activityTime}>
                      {formatRelativeTime(item.createdAt)}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
