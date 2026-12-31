import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import useAuth from '../hooks/useAuth';
import { getInitials } from '../utils/boardThemes';
import { LABEL_COLORS, LABEL_COLOR_MAP } from '../utils/cardHelpers';
import styles from './FilterPopover.module.css';

export default function FilterPopover({
  isOpen,
  onClose,
  board,
  filters,
  hasActiveFilters,
  onKeywordChange,
  onToggleBoolean,
  onToggleArrayItem,
  onClearFilters,
}) {
  const { user } = useAuth();
  const colorblindMode = Boolean(user?.preferences?.colorblindMode);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const t = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(t);
  }, [isOpen]);

  if (!isOpen || !board) return null;

  const boardLabelMap = new Map((board.labels || []).map((l) => [l.color, l.name]));

  return (
    <div className={styles.popover} role="dialog" aria-label="Filter cards">
      <div className={styles.header}>
        <h2 className={styles.title}>Filter</h2>
        <div className={styles.headerRight}>
          {hasActiveFilters && (
            <button type="button" className={styles.clearBtn} onClick={onClearFilters}>
              Clear all
            </button>
          )}
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label="Close filter popover"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      <div className={styles.section}>
        <label htmlFor="board-filter-keyword" className={styles.sectionLabel}>
          Keyword
        </label>
        <input
          ref={inputRef}
          id="board-filter-keyword"
          type="search"
          className={styles.searchInput}
          placeholder="Search cards, members, labels, and more."
          value={filters.keyword}
          onChange={(e) => onKeywordChange(e.target.value)}
        />
      </div>

      <div className={styles.section}>
        <span className={styles.sectionLabel}>Members</span>
        <label className={styles.checkRow}>
          <span className={styles.checkLeft}>
            <input
              type="checkbox"
              checked={filters.noMembers}
              onChange={() => onToggleBoolean('noMembers')}
            />
            <span>No members</span>
          </span>
        </label>

        <label className={styles.checkRow}>
          <span className={styles.checkLeft}>
            <input
              type="checkbox"
              checked={filters.assignedToMe}
              onChange={() => onToggleBoolean('assignedToMe')}
            />
            <span>Cards assigned to me</span>
          </span>
          <span className={styles.shortcutTag}>Q</span>
        </label>

        {(board.members || []).map((entry) => {
          const u = entry.user || {};
          return (
            <label key={u._id} className={styles.checkRow}>
              <span className={styles.checkLeft}>
                <input
                  type="checkbox"
                  checked={filters.memberIds.includes(u._id)}
                  onChange={() => onToggleArrayItem('memberIds', u._id)}
                />
                <span className={styles.avatar}>{getInitials(u.name)}</span>
                <span>{u.name}</span>
              </span>
            </label>
          );
        })}
      </div>

      <div className={styles.section}>
        <span className={styles.sectionLabel}>Card status</span>
        <label className={styles.checkRow}>
          <span className={styles.checkLeft}>
            <input
              type="checkbox"
              checked={filters.statusComplete}
              onChange={() => onToggleBoolean('statusComplete')}
            />
            <span>Marked as complete</span>
          </span>
        </label>
        <label className={styles.checkRow}>
          <span className={styles.checkLeft}>
            <input
              type="checkbox"
              checked={filters.statusIncomplete}
              onChange={() => onToggleBoolean('statusIncomplete')}
            />
            <span>Not marked as complete</span>
          </span>
        </label>
      </div>

      <div className={styles.section}>
        <span className={styles.sectionLabel}>Due date</span>
        <label className={styles.checkRow}>
          <span className={styles.checkLeft}>
            <input
              type="checkbox"
              checked={filters.dueNoDates}
              onChange={() => onToggleBoolean('dueNoDates')}
            />
            <span>No dates</span>
          </span>
        </label>
        <label className={styles.checkRow}>
          <span className={styles.checkLeft}>
            <input
              type="checkbox"
              checked={filters.dueOverdue}
              onChange={() => onToggleBoolean('dueOverdue')}
            />
            <span>Overdue</span>
          </span>
        </label>
        <label className={styles.checkRow}>
          <span className={styles.checkLeft}>
            <input
              type="checkbox"
              checked={filters.dueDay}
              onChange={() => onToggleBoolean('dueDay')}
            />
            <span>Due in the next day</span>
          </span>
        </label>
        <label className={styles.checkRow}>
          <span className={styles.checkLeft}>
            <input
              type="checkbox"
              checked={filters.dueWeek}
              onChange={() => onToggleBoolean('dueWeek')}
            />
            <span>Due in the next week</span>
          </span>
        </label>
        <label className={styles.checkRow}>
          <span className={styles.checkLeft}>
            <input
              type="checkbox"
              checked={filters.dueMonth}
              onChange={() => onToggleBoolean('dueMonth')}
            />
            <span>Due in the next month</span>
          </span>
        </label>
      </div>

      <div className={styles.section} style={{ marginBottom: 0 }}>
        <span className={styles.sectionLabel}>Labels</span>
        <label className={styles.checkRow}>
          <span className={styles.checkLeft}>
            <input
              type="checkbox"
              checked={filters.noLabels}
              onChange={() => onToggleBoolean('noLabels')}
            />
            <span>No labels</span>
          </span>
        </label>

        {LABEL_COLORS.map((color) => {
          const meta = LABEL_COLOR_MAP[color];
          const customName = boardLabelMap.get(color);
          return (
            <label key={color} className={styles.checkRow}>
              <input
                type="checkbox"
                checked={filters.labelColors.includes(color)}
                onChange={() => onToggleArrayItem('labelColors', color)}
              />
              <span
                className={styles.labelChip}
                style={{ backgroundColor: meta.bg, color: meta.text }}
              >
                {colorblindMode ? `${meta.symbol} ` : ''}
                {customName || meta.defaultName}
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}
