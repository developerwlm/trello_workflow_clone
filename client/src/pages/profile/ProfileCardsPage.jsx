import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpDown, ChevronDown, ListFilter } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getApiErrorMessage } from '../../api/axios';
import userApi from '../../api/userApi';
import ProfileShell from '../../components/ProfileShell';
import { useToast } from '../../context/ToastContext';
import useAuth from '../../hooks/useAuth';
import { formatShortDueDate, getChecklistProgress, getDueStatus, LABEL_COLOR_MAP } from '../../utils/cardHelpers';
import styles from './ProfilePages.module.css';

const INITIAL_CARD_FILTERS = {
  keyword: '',
  statusComplete: false,
  statusIncomplete: false,
  dueNoDates: false,
  dueOverdue: false,
  dueDay: false,
  dueWeek: false,
  dueMonth: false,
  boardId: '',
  activityWindow: '',
};

export default function ProfileCardsPage() {
  const { user } = useAuth();
  const toast = useToast();

  const [cards, setCards] = useState([]);
  const [boards, setBoards] = useState([]);
  const [loading, setLoading] = useState(true);

  const [sortBy, setSortBy] = useState('dueDate'); // 'dueDate' | 'board'
  const [sortOpen, setSortOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filters, setFilters] = useState(INITIAL_CARD_FILTERS);

  const toolbarRef = useRef(null);

  const loadCards = useCallback(async () => {
    setLoading(true);
    try {
      const data = await userApi.getMyCards();
      setCards(data.cards || []);
      setBoards(data.boards || []);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not load your cards'));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadCards();
  }, [loadCards]);

  useEffect(() => {
    function handleOutside(e) {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target)) {
        setSortOpen(false);
        setFilterOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const hasActiveFilters = useMemo(() => {
    return (
      Boolean(filters.keyword.trim()) ||
      filters.statusComplete ||
      filters.statusIncomplete ||
      filters.dueNoDates ||
      filters.dueOverdue ||
      filters.dueDay ||
      filters.dueWeek ||
      filters.dueMonth ||
      Boolean(filters.boardId) ||
      Boolean(filters.activityWindow)
    );
  }, [filters]);

  const visibleCards = useMemo(() => {
    const filtered = cards.filter((c) => {
      const q = filters.keyword.trim().toLowerCase();
      if (q && !c.title?.toLowerCase().includes(q)) return false;

      if (filters.statusComplete || filters.statusIncomplete) {
        let ok = false;
        if (filters.statusComplete && c.isCompleted) ok = true;
        if (filters.statusIncomplete && !c.isCompleted) ok = true;
        if (!ok) return false;
      }

      const hasDueFilter =
        filters.dueNoDates ||
        filters.dueOverdue ||
        filters.dueDay ||
        filters.dueWeek ||
        filters.dueMonth;
      if (hasDueFilter) {
        let ok = false;
        const dueStatus = getDueStatus(c.dueDate, c.isCompleted);
        const dueMs = c.dueDate ? new Date(c.dueDate).getTime() : null;
        const now = Date.now();
        if (filters.dueNoDates && !c.dueDate) ok = true;
        if (filters.dueOverdue && dueStatus === 'overdue') ok = true;
        if (filters.dueDay && dueMs && dueMs >= now && dueMs - now <= 86400000) ok = true;
        if (filters.dueWeek && dueMs && dueMs >= now && dueMs - now <= 7 * 86400000) ok = true;
        if (filters.dueMonth && dueMs && dueMs >= now && dueMs - now <= 30 * 86400000) ok = true;
        if (!ok) return false;
      }

      if (filters.boardId && (c.board?._id || c.board) !== filters.boardId) {
        return false;
      }

      if (filters.activityWindow) {
        const updatedMs = new Date(c.updatedAt).getTime();
        const ageMs = Date.now() - updatedMs;
        const limits = {
          day: 86400000,
          week: 7 * 86400000,
          month: 30 * 86400000,
          year: 365 * 86400000,
        };
        if (ageMs > (limits[filters.activityWindow] || Infinity)) {
          return false;
        }
      }

      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'board') {
        return (a.board?.title || '').localeCompare(b.board?.title || '');
      }
      if (!a.dueDate && !b.dueDate) return 0;
      if (!a.dueDate) return 1;
      if (!b.dueDate) return -1;
      return new Date(a.dueDate) - new Date(b.dueDate);
    });
  }, [cards, filters, sortBy]);

  const colorblindMode = Boolean(user?.preferences?.colorblindMode);

  return (
    <ProfileShell title="Cards">
      <h1 className={styles.pageTitle}>Cards</h1>

      <div className={styles.toolbar} ref={toolbarRef}>
        <div className={styles.popoverWrap}>
          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={() => {
              setSortOpen((p) => !p);
              setFilterOpen(false);
            }}
          >
            <ArrowUpDown size={14} aria-hidden="true" />
            <span>{sortBy === 'dueDate' ? 'Sort by due date' : 'Sort by board'}</span>
            <ChevronDown size={14} aria-hidden="true" />
          </button>

          {sortOpen && (
            <div className={styles.dropdownMenu} role="menu" aria-label="Sort cards">
              <button
                type="button"
                role="menuitem"
                className={`${styles.dropdownItem} ${
                  sortBy === 'board' ? styles.dropdownItemActive : ''
                }`}
                onClick={() => {
                  setSortBy('board');
                  setSortOpen(false);
                }}
              >
                Sort by board
              </button>
              <button
                type="button"
                role="menuitem"
                className={`${styles.dropdownItem} ${
                  sortBy === 'dueDate' ? styles.dropdownItemActive : ''
                }`}
                onClick={() => {
                  setSortBy('dueDate');
                  setSortOpen(false);
                }}
              >
                Sort by due date
              </button>
            </div>
          )}
        </div>

        <div className={styles.popoverWrap}>
          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={() => {
              setFilterOpen((p) => !p);
              setSortOpen(false);
            }}
          >
            <ListFilter size={14} aria-hidden="true" />
            <span>Filter cards</span>
          </button>

          {filterOpen && (
            <div className={styles.filterPanel} role="dialog" aria-label="Filter cards">
              <div className={styles.field} style={{ marginBottom: 12 }}>
                <label htmlFor="cards-keyword" className={styles.label}>
                  Card
                </label>
                <input
                  id="cards-keyword"
                  type="search"
                  className={styles.input}
                  placeholder="Enter a keyword…"
                  value={filters.keyword}
                  onChange={(e) => setFilters((p) => ({ ...p, keyword: e.target.value }))}
                />
                <span className={styles.choiceHint}>Filter by card name keyword.</span>
              </div>

              <div className={styles.checkGroup} style={{ marginBottom: 12 }}>
                <span className={styles.label}>Card status</span>
                <label className={styles.choiceRow}>
                  <input
                    type="checkbox"
                    checked={filters.statusComplete}
                    onChange={() =>
                      setFilters((p) => ({ ...p, statusComplete: !p.statusComplete }))
                    }
                  />
                  <span>Marked as complete</span>
                </label>
                <label className={styles.choiceRow}>
                  <input
                    type="checkbox"
                    checked={filters.statusIncomplete}
                    onChange={() =>
                      setFilters((p) => ({ ...p, statusIncomplete: !p.statusIncomplete }))
                    }
                  />
                  <span>Not marked as complete</span>
                </label>
              </div>

              <div className={styles.checkGroup} style={{ marginBottom: 12 }}>
                <span className={styles.label}>Due date</span>
                {[
                  ['dueNoDates', 'No dates'],
                  ['dueOverdue', 'Overdue'],
                  ['dueDay', 'Due in the next day'],
                  ['dueWeek', 'Due in the next seven days'],
                  ['dueMonth', 'Due in the next month'],
                ].map(([key, label]) => (
                  <label key={key} className={styles.choiceRow}>
                    <input
                      type="checkbox"
                      checked={filters[key]}
                      onChange={() => setFilters((p) => ({ ...p, [key]: !p[key] }))}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>

              <div className={styles.field} style={{ marginBottom: 12 }}>
                <label htmlFor="cards-board-filter" className={styles.label}>
                  Board
                </label>
                <select
                  id="cards-board-filter"
                  className={styles.select}
                  value={filters.boardId}
                  onChange={(e) => setFilters((p) => ({ ...p, boardId: e.target.value }))}
                >
                  <option value="">All boards</option>
                  {boards.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className={styles.field}>
                <label htmlFor="cards-activity-filter" className={styles.label}>
                  Activity
                </label>
                <select
                  id="cards-activity-filter"
                  className={styles.select}
                  value={filters.activityWindow}
                  onChange={(e) =>
                    setFilters((p) => ({ ...p, activityWindow: e.target.value }))
                  }
                >
                  <option value="">Any time</option>
                  <option value="day">Active in the last day</option>
                  <option value="week">Active in the last week</option>
                  <option value="month">Active in the last month</option>
                  <option value="year">Active in the last year</option>
                </select>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          className={styles.secondaryBtn}
          disabled={!hasActiveFilters}
          onClick={() => setFilters(INITIAL_CARD_FILTERS)}
        >
          Clear filters
        </button>
      </div>

      {loading ? (
        <div className={styles.emptyBox}>
          <p className={styles.emptyBoxTitle}>Loading cards...</p>
        </div>
      ) : visibleCards.length === 0 ? (
        <div className={styles.emptyBox}>
          <h2 className={styles.emptyBoxTitle}>
            No visible cards. You must be added to a card for it to appear here.
          </h2>
        </div>
      ) : (
        visibleCards.map((card) => {
          const boardId = card.board?._id || card.board;
          const dueStatus = getDueStatus(card.dueDate, card.isCompleted);
          const checklist = getChecklistProgress(card.checklist);

          return (
            <Link
              key={card._id}
              to={`/boards/${boardId}?card=${card._id}`}
              className={styles.assignedCardRow}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--tb-text-strong)' }}>
                  {card.title}
                </div>
                <div className={styles.pillRow}>
                  {card.board?.title && (
                    <span className={styles.miniPill}>{card.board.title}</span>
                  )}
                  {card.list?.title && (
                    <span className={styles.miniPill}>in {card.list.title}</span>
                  )}
                  {card.labels?.map((lbl, idx) => {
                    const meta = LABEL_COLOR_MAP[lbl.color] || LABEL_COLOR_MAP.blue;
                    return (
                      <span
                        key={`${lbl.color}-${idx}`}
                        className={styles.miniPill}
                        style={{ backgroundColor: meta.bg, color: meta.text }}
                      >
                        {colorblindMode ? `${meta.symbol} ` : ''}
                        {lbl.name || meta.defaultName}
                      </span>
                    );
                  })}
                  {checklist.total > 0 && (
                    <span className={styles.miniPill}>
                      Checklist {checklist.completed}/{checklist.total}
                    </span>
                  )}
                </div>
              </div>

              {dueStatus && (
                <span
                  className={styles.miniPill}
                  style={
                    dueStatus === 'overdue'
                      ? { background: '#C9372C', color: '#fff' }
                      : dueStatus === 'due_soon'
                      ? { background: '#F5CD47', color: '#172B4D' }
                      : dueStatus === 'completed'
                      ? { background: '#1F845A', color: '#fff' }
                      : undefined
                  }
                >
                  {formatShortDueDate(card.dueDate)}
                </span>
              )}
            </Link>
          );
        })
      )}
    </ProfileShell>
  );
}
