import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Inbox,
  ListFilter,
  Lock,
  MoreHorizontal,
  Plus,
} from 'lucide-react';
import { formatRelativeTime } from '../utils/boardThemes';
import { getDueStatus, LABEL_COLOR_MAP } from '../utils/cardHelpers';
import styles from './BoardSplitPanes.module.css';

function startOfDayKey(dateInput) {
  const d = new Date(dateInput);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function InboxPane({
  lists,
  cards,
  notifications = [],
  onCreateCard,
  onOpenCard,
  onMarkRead,
  onMarkAllRead,
}) {
  const navigate = useNavigate();
  const [quickTitle, setQuickTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [showFilter, setShowFilter] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [tab, setTab] = useState('cards'); // 'cards' | 'alerts'

  const targetInboxList = useMemo(() => {
    return (
      lists.find((l) => /^inbox$/i.test(l.title)) ||
      lists.find((l) => /^to do$/i.test(l.title)) ||
      lists[0] ||
      null
    );
  }, [lists]);

  const inboxCards = useMemo(() => {
    if (!targetInboxList) return [];
    const q = filterText.trim().toLowerCase();
    return cards
      .filter((c) => c.list === targetInboxList._id)
      .filter((c) => (!q ? true : c.title?.toLowerCase().includes(q)));
  }, [cards, targetInboxList, filterText]);

  const filteredNotifs = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return notifications.filter((n) => (!q ? true : n.message?.toLowerCase().includes(q)));
  }, [notifications, filterText]);

  async function handleQuickAdd(e) {
    e.preventDefault();
    const trimmed = quickTitle.trim();
    if (!trimmed || !targetInboxList || creating) return;
    setCreating(true);
    try {
      await onCreateCard(targetInboxList._id, { title: trimmed });
      setQuickTitle('');
    } finally {
      setCreating(false);
    }
  }

  return (
    <aside className={styles.inboxPane} aria-label="Inbox">
      <div className={styles.paneHeader}>
        <div className={styles.paneHeaderLeft}>
          <Inbox size={16} aria-hidden="true" />
          <h2 className={styles.paneTitle}>Inbox</h2>
        </div>

        <div className={styles.paneHeaderActions}>
          <button
            type="button"
            className={`${styles.paneIconBtn} ${showFilter ? styles.paneIconBtnActive : ''}`}
            aria-label="Filter inbox"
            onClick={() => setShowFilter((p) => !p)}
            title="Filter inbox"
          >
            <ListFilter size={15} />
          </button>

          <div className={styles.menuWrap}>
            <button
              type="button"
              className={styles.paneIconBtn}
              aria-label="Inbox options"
              onClick={() => setMenuOpen((p) => !p)}
            >
              <MoreHorizontal size={15} />
            </button>

            {menuOpen && (
              <div className={styles.miniMenu} role="menu">
                <button
                  type="button"
                  role="menuitem"
                  className={styles.miniMenuItem}
                  onClick={() => {
                    setTab('cards');
                    setMenuOpen(false);
                  }}
                >
                  Show quick cards ({inboxCards.length})
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.miniMenuItem}
                  onClick={() => {
                    setTab('alerts');
                    setMenuOpen(false);
                  }}
                >
                  Show notifications ({notifications.length})
                </button>
                {onMarkAllRead && (
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.miniMenuItem}
                    onClick={() => {
                      onMarkAllRead();
                      setMenuOpen(false);
                    }}
                  >
                    Mark all notifications read
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {showFilter && (
        <div className={styles.filterWrap}>
          <input
            type="search"
            className={styles.filterInput}
            placeholder="Filter inbox..."
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            autoFocus
          />
        </div>
      )}

      <form className={styles.inboxAddForm} onSubmit={handleQuickAdd}>
        <input
          type="text"
          className={styles.inboxAddInput}
          placeholder={
            targetInboxList ? `Add a card to ${targetInboxList.title}` : 'Add a card'
          }
          aria-label="Quick add card to inbox"
          value={quickTitle}
          disabled={!targetInboxList || creating}
          onChange={(e) => setQuickTitle(e.target.value)}
        />
        {quickTitle.trim() && (
          <button type="submit" className={styles.inboxAddSubmit} disabled={creating}>
            <Plus size={14} />
          </button>
        )}
      </form>

      <div className={styles.inboxTabRow}>
        <button
          type="button"
          className={`${styles.inboxTab} ${tab === 'cards' ? styles.inboxTabActive : ''}`}
          onClick={() => setTab('cards')}
        >
          {targetInboxList ? targetInboxList.title : 'Queue'} ({inboxCards.length})
        </button>
        <button
          type="button"
          className={`${styles.inboxTab} ${tab === 'alerts' ? styles.inboxTabActive : ''}`}
          onClick={() => setTab('alerts')}
        >
          <Bell size={12} />
          <span>Alerts ({notifications.filter((n) => !n.isRead).length})</span>
        </button>
      </div>

      <div className={styles.paneScroll}>
        {tab === 'cards' ? (
          inboxCards.length === 0 ? (
            <div className={styles.inboxEmptyState}>
              <h3 className={styles.inboxEmptyTitle}>Consolidate your to-dos</h3>
              <p className={styles.inboxEmptyBody}>
                Type above to capture tasks straight into{' '}
                <strong>{targetInboxList?.title || 'your board'}</strong> without losing
                flow.
              </p>
            </div>
          ) : (
            <div className={styles.inboxList}>
              {inboxCards.map((c) => (
                <button
                  key={c._id}
                  type="button"
                  className={styles.inboxCardItem}
                  onClick={() => onOpenCard(c)}
                >
                  <div className={styles.inboxCardTitle}>{c.title}</div>
                  {c.labels?.length > 0 && (
                    <div className={styles.inboxCardDots}>
                      {c.labels.map((l, i) => (
                        <span
                          key={`${l.color}-${i}`}
                          className={styles.inboxDot}
                          style={{
                            backgroundColor:
                              LABEL_COLOR_MAP[l.color]?.bg || 'var(--tb-primary)',
                          }}
                        />
                      ))}
                    </div>
                  )}
                </button>
              ))}
            </div>
          )
        ) : filteredNotifs.length === 0 ? (
          <div className={styles.inboxEmptyState}>
            <h3 className={styles.inboxEmptyTitle}>All caught up</h3>
            <p className={styles.inboxEmptyBody}>No notifications to display right now.</p>
          </div>
        ) : (
          <div className={styles.inboxList}>
            {filteredNotifs.slice(0, 18).map((n) => (
              <button
                key={n._id}
                type="button"
                className={`${styles.inboxCardItem} ${
                  !n.isRead ? styles.inboxNotifUnread : ''
                }`}
                onClick={async () => {
                  if (!n.isRead && onMarkRead) await onMarkRead(n._id);
                  const cId = n.card?._id || n.card;
                  const bId = n.board?._id || n.board;
                  if (cId) {
                    const matched = cards.find((item) => item._id === cId);
                    if (matched) {
                      onOpenCard(matched);
                      return;
                    }
                    if (bId) {
                      navigate(`/boards/${bId}?card=${cId}`);
                      return;
                    }
                  }
                  if (bId) {
                    navigate(`/boards/${bId}`);
                  }
                }}
              >
                <div className={styles.inboxCardTitle}>{n.message}</div>
                <div className={styles.inboxNotifTime}>
                  {formatRelativeTime(n.createdAt)}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className={styles.inboxFooter}>
        <Lock size={12} aria-hidden="true" />
        <span>Inbox keeps you in flow on this board</span>
      </div>
    </aside>
  );
}

export function PlannerPane({ cards, onOpenCard, onToggleCardCompleted }) {
  const [cursorDate, setCursorDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  });
  const [hideCompleted, setHideCompleted] = useState(false);
  const [onlyScheduledDays, setOnlyScheduledDays] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const cardsByDayKey = useMemo(() => {
    const map = new Map();
    for (const c of cards) {
      if (!c.dueDate) continue;
      if (hideCompleted && c.isCompleted) continue;
      const key = startOfDayKey(c.dueDate);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(c);
    }
    return map;
  }, [cards, hideCompleted]);

  const agendaDays = useMemo(() => {
    const todayKey = startOfDayKey(Date.now());
    const tomorrowDate = new Date();
    tomorrowDate.setDate(tomorrowDate.getDate() + 1);
    const tomorrowKey = startOfDayKey(tomorrowDate);

    const days = [];
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(
        cursorDate.getFullYear(),
        cursorDate.getMonth(),
        cursorDate.getDate() + i
      );
      const key = startOfDayKey(d);
      const dayCards = cardsByDayKey.get(key) || [];
      if (onlyScheduledDays && dayCards.length === 0) continue;

      let relativeTag = '';
      if (key === todayKey) relativeTag = 'Today';
      else if (key === tomorrowKey) relativeTag = 'Tomorrow';

      const dateLabel = d.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'long',
        day: 'numeric',
      });

      days.push({
        key,
        relativeTag,
        dateLabel,
        isToday: key === todayKey,
        dayCards,
      });
    }
    return days;
  }, [cursorDate, cardsByDayKey, onlyScheduledDays]);

  const monthLabel = cursorDate.toLocaleDateString('en-US', { month: 'short' });

  return (
    <aside className={styles.plannerPane} aria-label="Planner">
      <div className={styles.paneHeader}>
        <div className={styles.plannerNavGroup}>
          <span className={styles.monthTag}>
            <CalendarDays size={15} aria-hidden="true" />
            <span>{monthLabel}</span>
          </span>

          <div className={styles.plannerStepBtns}>
            <button
              type="button"
              className={styles.plannerStepBtn}
              aria-label="Previous 7 days"
              onClick={() =>
                setCursorDate(
                  (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - 7)
                )
              }
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              className={styles.plannerTodayBtn}
              onClick={() => {
                const now = new Date();
                setCursorDate(new Date(now.getFullYear(), now.getMonth(), now.getDate()));
              }}
            >
              Today
            </button>
            <button
              type="button"
              className={styles.plannerStepBtn}
              aria-label="Next 7 days"
              onClick={() =>
                setCursorDate(
                  (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7)
                )
              }
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        <div className={styles.menuWrap}>
          <button
            type="button"
            className={styles.paneIconBtn}
            aria-label="Planner options"
            onClick={() => setMenuOpen((p) => !p)}
          >
            <MoreHorizontal size={15} />
          </button>

          {menuOpen && (
            <div className={styles.miniMenu} role="menu">
              <button
                type="button"
                role="menuitem"
                className={styles.miniMenuItem}
                onClick={() => {
                  setOnlyScheduledDays((p) => !p);
                  setMenuOpen(false);
                }}
              >
                {onlyScheduledDays ? 'Show all 7 days' : 'Only show days with cards'}
              </button>
              <button
                type="button"
                role="menuitem"
                className={styles.miniMenuItem}
                onClick={() => {
                  setHideCompleted((p) => !p);
                  setMenuOpen(false);
                }}
              >
                {hideCompleted ? 'Show completed cards' : 'Hide completed cards'}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className={styles.paneScroll}>
        {agendaDays.length === 0 ? (
          <div className={styles.plannerEmptyAll}>No scheduled cards in this 7-day range.</div>
        ) : (
          agendaDays.map((day) => (
            <section key={day.key} className={styles.plannerDayBlock}>
              <h3 className={styles.plannerDayHeading}>
                {day.relativeTag && (
                  <strong className={styles.plannerRelTag}>{day.relativeTag}</strong>
                )}
                <span className={styles.plannerDateText}>{day.dateLabel}</span>
              </h3>

              {day.dayCards.length === 0 ? (
                <p className={styles.plannerNothing}>
                  {day.isToday ? 'Nothing planned today' : 'Nothing planned'}
                </p>
              ) : (
                <div className={styles.plannerCardList}>
                  {day.dayCards.map((c) => {
                    const status = getDueStatus(c.dueDate, c.isCompleted);
                    return (
                      <div key={c._id} className={styles.plannerCardRow}>
                        <button
                          type="button"
                          className={`${styles.plannerCheck} ${
                            c.isCompleted ? styles.plannerCheckDone : ''
                          }`}
                          aria-label={c.isCompleted ? 'Mark incomplete' : 'Mark complete'}
                          onClick={() => onToggleCardCompleted(c)}
                        >
                          {c.isCompleted && <Check size={10} strokeWidth={3} />}
                        </button>
                        <button
                          type="button"
                          className={styles.plannerCardBtn}
                          onClick={() => onOpenCard(c)}
                        >
                          <span
                            className={`${styles.plannerCardTitle} ${
                              c.isCompleted ? styles.plannerCardDone : ''
                            }`}
                          >
                            {c.title}
                          </span>
                          <span
                            className={`${styles.plannerTimeTag} ${
                              status === 'overdue'
                                ? styles.plannerOverdue
                                : status === 'completed'
                                  ? styles.plannerComplete
                                  : ''
                            }`}
                          >
                            {new Date(c.dueDate).toLocaleTimeString('en-US', {
                              hour: 'numeric',
                              minute: '2-digit',
                            })}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          ))
        )}
      </div>
    </aside>
  );
}
