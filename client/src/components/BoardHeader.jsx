import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CalendarRange,
  Check,
  ChevronDown,
  Columns3,
  Download,
  Gauge,
  LayoutTemplate,
  ListFilter,
  MoreHorizontal,
  Plug,
  Star,
  Table2,
  Tag,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { CARD_TEMPLATES, getInitials, isLightBoardBackground } from '../utils/boardThemes';
import FilterPopover from './FilterPopover';
import styles from './BoardHeader.module.css';

const VIEW_OPTIONS = [
  { id: 'board', label: 'Board', icon: Columns3 },
  { id: 'table', label: 'Table', icon: Table2 },
  { id: 'calendar', label: 'Calendar', icon: Calendar },
  { id: 'dashboard', label: 'Dashboard', icon: Gauge },
  { id: 'timeline', label: 'Timeline', icon: CalendarRange },
];

export default function BoardHeader({
  board,
  lists = [],
  viewMode = 'board',
  onBack,
  onChangeViewMode,
  filterOpen,
  onToggleFilterOpen,
  onCloseFilter,
  filters,
  hasActiveFilters,
  activeFilterCount,
  onKeywordChange,
  onToggleBooleanFilter,
  onToggleArrayFilter,
  onClearFilters,
  onRenameBoard,
  onToggleStar,
  onOpenAutomation,
  boardButtons = [],
  onRunBoardButton,
  onOpenShare,
  onOpenMenu,
  labelsExpanded = false,
  onToggleLabelsExpanded,
  onExportBoardJson,
  onCreateTemplateCard,
}) {
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(board.title);
  const [viewsOpen, setViewsOpen] = useState(false);
  const [powerUpsOpen, setPowerUpsOpen] = useState(false);
  const [tplListId, setTplListId] = useState(lists[0]?._id || '');

  const inputRef = useRef(null);
  const filterContainerRef = useRef(null);
  const viewsContainerRef = useRef(null);
  const powerUpsContainerRef = useRef(null);

  useEffect(() => {
    setDraftTitle(board.title);
  }, [board.title]);

  useEffect(() => {
    if (lists.length > 0 && !tplListId) {
      setTplListId(lists[0]._id);
    }
  }, [lists, tplListId]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  useEffect(() => {
    function handleOutside(e) {
      if (filterOpen && filterContainerRef.current && !filterContainerRef.current.contains(e.target)) {
        onCloseFilter();
      }
      if (viewsOpen && viewsContainerRef.current && !viewsContainerRef.current.contains(e.target)) {
        setViewsOpen(false);
      }
      if (
        powerUpsOpen &&
        powerUpsContainerRef.current &&
        !powerUpsContainerRef.current.contains(e.target)
      ) {
        setPowerUpsOpen(false);
      }
    }
    function handleEsc(e) {
      if (e.key === 'Escape') {
        setViewsOpen(false);
        setPowerUpsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [filterOpen, viewsOpen, powerUpsOpen, onCloseFilter]);

  async function commitRename() {
    const trimmed = draftTitle.trim();
    setEditing(false);
    if (!trimmed || trimmed === board.title) {
      setDraftTitle(board.title);
      return;
    }
    await onRenameBoard(trimmed);
  }

  const members = board.members || [];
  const visibleMembers = members.slice(0, 5);
  const extraCount = members.length - visibleMembers.length;
  const activeViewMeta = VIEW_OPTIONS.find((v) => v.id === viewMode) || VIEW_OPTIONS[0];
  const ActiveViewIcon = activeViewMeta.icon;
  const lightCanvas = isLightBoardBackground(board?.background);

  return (
    <div className={`${styles.header} ${lightCanvas ? styles.headerLight : ''}`}>
      <div className={styles.left}>
        <div className={styles.leftTitleGroup}>
          {onBack && (
            <button
              type="button"
              className={styles.backBtn}
              onClick={onBack}
              aria-label={viewMode !== 'board' ? 'Back to board' : 'Back'}
              title={viewMode !== 'board' ? 'Back to board' : 'Go back'}
            >
              <ArrowLeft size={16} aria-hidden="true" />
            </button>
          )}
          {editing ? (
            <input
              ref={inputRef}
              type="text"
              className={styles.titleInput}
              aria-label="Edit board title"
              value={draftTitle}
              maxLength={120}
              onChange={(e) => setDraftTitle(e.target.value)}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitRename();
                } else if (e.key === 'Escape') {
                  setDraftTitle(board.title);
                  setEditing(false);
                }
              }}
            />
          ) : (
            <h1 className={styles.titleHeading}>
              <button
                type="button"
                className={styles.titleBtn}
                onClick={() => setEditing(true)}
                title="Click to rename board"
              >
                {board.title}
              </button>
            </h1>
          )}
        </div>

        <div className={styles.viewsWrap} ref={viewsContainerRef}>
          <button
            type="button"
            className={`${styles.viewsBtn} ${viewsOpen ? styles.viewsBtnActive : ''}`}
            aria-label="Switch board view"
            aria-expanded={viewsOpen}
            onClick={() => {
              setViewsOpen((prev) => !prev);
              setPowerUpsOpen(false);
            }}
            title={`View: ${activeViewMeta.label}`}
          >
            <ActiveViewIcon size={15} aria-hidden="true" />
            <ChevronDown size={13} aria-hidden="true" />
          </button>

          {viewsOpen && (
            <div className={styles.viewsPopover} role="dialog" aria-label="Views">
              <div className={styles.popoverHeader}>
                <span className={styles.popoverSpacer} />
                <span className={styles.popoverTitle}>Views</span>
                <button
                  type="button"
                  className={styles.popoverClose}
                  aria-label="Close views menu"
                  onClick={() => setViewsOpen(false)}
                >
                  <X size={15} />
                </button>
              </div>

              <div className={styles.viewsList}>
                {VIEW_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const selected = opt.id === viewMode;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={`${styles.viewItem} ${selected ? styles.viewItemActive : ''}`}
                      onClick={() => {
                        onChangeViewMode?.(opt.id);
                        setViewsOpen(false);
                      }}
                    >
                      <Icon size={15} aria-hidden="true" />
                      <span>{opt.label}</span>
                      {selected && <Check size={14} className={styles.viewCheck} />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className={styles.right}>
        <div className={styles.avatarStack} aria-label="Board members">
          {visibleMembers.map((entry) => {
            const memberUser = entry.user || {};
            const isOwner = entry.role === 'owner';
            return (
              <span
                key={memberUser._id || memberUser.email}
                className={`${styles.memberAvatar} ${isOwner ? styles.ownerBadge : ''}`}
                title={`${memberUser.name || 'Member'} (${entry.role})`}
              >
                {memberUser.avatarUrl ? (
                  <img
                    src={memberUser.avatarUrl}
                    alt={memberUser.name}
                    className={styles.memberImg}
                  />
                ) : (
                  getInitials(memberUser.name)
                )}
              </span>
            );
          })}
          {extraCount > 0 && (
            <span className={`${styles.memberAvatar} ${styles.extraBadge}`}>
              +{extraCount}
            </span>
          )}
        </div>

        <div className={styles.powerUpsWrap} ref={powerUpsContainerRef}>
          <button
            type="button"
            className={`${styles.iconBtn} ${powerUpsOpen ? styles.iconBtnActive : ''}`}
            onClick={() => {
              setPowerUpsOpen((p) => !p);
              setViewsOpen(false);
            }}
            title="Power-Ups & board tools"
            aria-label="Power-Ups and board tools"
            aria-expanded={powerUpsOpen}
          >
            <Plug size={15} aria-hidden="true" />
          </button>

          {powerUpsOpen && (
            <div className={styles.powerUpsPopover} role="dialog" aria-label="Power-Ups">
              <div className={styles.popoverHeader}>
                <span className={styles.popoverSpacer} />
                <span className={styles.popoverTitle}>Power-Ups</span>
                <button
                  type="button"
                  className={styles.popoverClose}
                  aria-label="Close Power-Ups"
                  onClick={() => setPowerUpsOpen(false)}
                >
                  <X size={15} />
                </button>
              </div>

              <div className={styles.powerUpsBody}>
                <button
                  type="button"
                  className={styles.powerUpItem}
                  onClick={() => {
                    onToggleLabelsExpanded?.();
                    setPowerUpsOpen(false);
                  }}
                >
                  <Tag size={14} aria-hidden="true" />
                  <span>{labelsExpanded ? 'Hide label text on cards' : 'Show label text on cards'}</span>
                </button>

                <button
                  type="button"
                  className={styles.powerUpItem}
                  onClick={() => {
                    setPowerUpsOpen(false);
                    onExportBoardJson?.();
                  }}
                >
                  <Download size={14} aria-hidden="true" />
                  <span>Export board JSON</span>
                </button>

                <button
                  type="button"
                  className={styles.powerUpItem}
                  onClick={() => {
                    setPowerUpsOpen(false);
                    onOpenAutomation?.();
                  }}
                >
                  <Zap size={14} aria-hidden="true" />
                  <span>Automation rules</span>
                </button>

                {lists.length > 0 && (
                  <div className={styles.powerUpTplSection}>
                    <div className={styles.powerUpSubhead}>Quick card template</div>
                    <select
                      className={styles.powerUpSelect}
                      aria-label="Target list for card template"
                      value={tplListId}
                      onChange={(e) => setTplListId(e.target.value)}
                    >
                      {lists.map((l) => (
                        <option key={l._id} value={l._id}>
                          {l.title}
                        </option>
                      ))}
                    </select>
                    {CARD_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        className={styles.powerUpItem}
                        onClick={() => {
                          if (!tplListId) return;
                          onCreateTemplateCard?.(tplListId, {
                            title: tpl.title,
                            description: tpl.description,
                            labels: tpl.labels,
                            coverColor: tpl.coverColor,
                            checklist: tpl.checklist,
                          });
                          setPowerUpsOpen(false);
                        }}
                      >
                        <LayoutTemplate size={14} aria-hidden="true" />
                        <span>{tpl.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {boardButtons.slice(0, 3).map((btnRule) => (
          <button
            key={btnRule._id}
            type="button"
            className={styles.boardButtonPill}
            onClick={() => onRunBoardButton?.(btnRule)}
            title={`Run board button: ${btnRule.name}`}
          >
            <Zap size={13} aria-hidden="true" />
            <span>{btnRule.name}</span>
          </button>
        ))}

        <button
          type="button"
          className={styles.iconBtn}
          onClick={onOpenAutomation}
          title="Board automation"
          aria-label="Board automation"
        >
          <Zap size={15} aria-hidden="true" />
        </button>

        <div className={styles.filterGroup} ref={filterContainerRef}>
          <button
            type="button"
            className={`${styles.filterBtn} ${hasActiveFilters ? styles.filterBtnActive : ''}`}
            onClick={onToggleFilterOpen}
            aria-expanded={filterOpen}
            title="Filter cards (F)"
          >
            <ListFilter size={15} aria-hidden="true" />
            {hasActiveFilters && (
              <>
                <span className={styles.filterCount}>{activeFilterCount}</span>
                <span
                  role="button"
                  tabIndex={0}
                  className={styles.filterClearQuick}
                  aria-label="Clear active filters"
                  onClick={(e) => {
                    e.stopPropagation();
                    onClearFilters();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.stopPropagation();
                      e.preventDefault();
                      onClearFilters();
                    }
                  }}
                >
                  <X size={12} />
                </span>
              </>
            )}
          </button>

          <FilterPopover
            isOpen={filterOpen}
            onClose={onCloseFilter}
            board={board}
            filters={filters}
            hasActiveFilters={hasActiveFilters}
            onKeywordChange={onKeywordChange}
            onToggleBoolean={onToggleBooleanFilter}
            onToggleArrayItem={onToggleArrayFilter}
            onClearFilters={onClearFilters}
          />
        </div>

        <button
          type="button"
          className={`${styles.iconBtn} ${board.isStarred ? styles.starActive : ''}`}
          onClick={onToggleStar}
          aria-label={board.isStarred ? 'Unstar board' : 'Star board'}
          aria-pressed={Boolean(board.isStarred)}
        >
          <Star size={16} fill={board.isStarred ? '#E2B203' : 'none'} />
        </button>

        <button
          type="button"
          className={styles.iconBtn}
          onClick={onOpenShare}
          title="Board members & sharing"
          aria-label="Board members and sharing"
        >
          <Users size={15} />
        </button>

        <button type="button" className={styles.shareBtn} onClick={onOpenShare}>
          <UserPlus size={15} aria-hidden="true" />
          <span>Share</span>
        </button>

        <button
          type="button"
          className={styles.menuBtn}
          onClick={onOpenMenu}
          aria-label="Show board menu"
        >
          <MoreHorizontal size={17} />
        </button>
      </div>
    </div>
  );
}
