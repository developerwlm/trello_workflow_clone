import { useEffect, useRef, useState } from 'react';
import { Draggable, Droppable } from '@hello-pangea/dnd';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  ChevronsLeft,
  ChevronsRight,
  Copy,
  Eye,
  GripVertical,
  LayoutTemplate,
  MoreHorizontal,
  Pencil,
  Pin,
  Plus,
  X,
  Zap,
} from 'lucide-react';
import {
  CARD_TEMPLATES,
  LIST_COLOR_OPTIONS,
  LIST_COLOR_VAR_MAP,
} from '../utils/boardThemes';
import CardItem from './CardItem';
import styles from './ListColumn.module.css';

export default function ListColumn({
  list,
  index,
  totalLists,
  allLists = [],
  cards,
  totalUnfilteredCount,
  labelsExpanded,
  dragDisabled,
  isPinned = false,
  isWatched = false,
  columnProvided,
  columnSnapshot,
  onRenameList,
  onChangeListColor,
  onToggleCollapse,
  onArchiveList,
  onReorderList,
  onCopyList,
  onMoveAllCards,
  onSortListCards,
  onTogglePinList,
  onToggleWatchList,
  onOpenListAutomation,
  onCreateCard,
  onToggleLabelsExpanded,
  onToggleCardCompleted,
  onOpenCard,
  onQuickEditCard,
}) {
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(list.title);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuSubview, setMenuSubview] = useState('main'); // 'main' | 'copy' | 'move' | 'moveAll' | 'sort'
  const [colorExpanded, setColorExpanded] = useState(true);
  const [autoExpanded, setAutoExpanded] = useState(true);
  const [copyListTitle, setCopyListTitle] = useState(`${list.title} (copy)`);
  const [moveTargetIdx, setMoveTargetIdx] = useState(index);
  const [moveAllTargetListId, setMoveAllTargetListId] = useState('');
  const [submittingMenuAction, setSubmittingMenuAction] = useState(false);

  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [addingCard, setAddingCard] = useState(false);
  const [cardTitle, setCardTitle] = useState('');
  const [submittingCard, setSubmittingCard] = useState(false);

  const inputRef = useRef(null);
  const menuRef = useRef(null);
  const templateRef = useRef(null);
  const composerRef = useRef(null);

  useEffect(() => {
    setDraftTitle(list.title);
    setCopyListTitle(`${list.title} (copy)`);
  }, [list.title]);

  useEffect(() => {
    setMoveTargetIdx(index);
  }, [index]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  useEffect(() => {
    if (addingCard) {
      composerRef.current?.focus();
    }
  }, [addingCard]);

  useEffect(() => {
    if (!menuOpen && !templateMenuOpen) return undefined;
    function handleOutside(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
        setMenuSubview('main');
      }
      if (templateRef.current && !templateRef.current.contains(e.target)) {
        setTemplateMenuOpen(false);
      }
    }
    function handleEsc(e) {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setMenuSubview('main');
        setTemplateMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [menuOpen, templateMenuOpen]);

  async function commitRename() {
    const trimmed = draftTitle.trim();
    setEditing(false);
    if (!trimmed || trimmed === list.title) {
      setDraftTitle(list.title);
      return;
    }
    await onRenameList(list._id, trimmed);
  }

  async function submitNewCard() {
    const trimmed = cardTitle.trim();
    if (!trimmed || submittingCard) return;

    setSubmittingCard(true);
    try {
      await onCreateCard(list._id, { title: trimmed });
      setCardTitle('');
      setTimeout(() => composerRef.current?.focus(), 0);
    } finally {
      setSubmittingCard(false);
    }
  }

  async function handleInsertTemplate(tpl) {
    setTemplateMenuOpen(false);
    await onCreateCard(list._id, {
      title: tpl.title,
      description: tpl.description,
      labels: tpl.labels,
      coverColor: tpl.coverColor,
      checklist: tpl.checklist,
    });
  }

  function openMenu() {
    const next = !menuOpen;
    setMenuOpen(next);
    if (next) {
      setMenuSubview('main');
      setCopyListTitle(`${list.title} (copy)`);
      setMoveTargetIdx(index);
      const firstOther = allLists.find((l) => l._id !== list._id);
      setMoveAllTargetListId(firstOther?._id || '');
    }
  }

  async function handleCopyListSubmit(e) {
    e.preventDefault();
    const trimmed = copyListTitle.trim();
    if (!trimmed || submittingMenuAction || !onCopyList) return;
    setSubmittingMenuAction(true);
    try {
      await onCopyList(list, trimmed);
      setMenuOpen(false);
      setMenuSubview('main');
    } finally {
      setSubmittingMenuAction(false);
    }
  }

  async function handleMoveListSubmit(e) {
    e.preventDefault();
    if (submittingMenuAction) return;
    setSubmittingMenuAction(true);
    try {
      await onReorderList(list._id, Number(moveTargetIdx));
      setMenuOpen(false);
      setMenuSubview('main');
    } finally {
      setSubmittingMenuAction(false);
    }
  }

  async function handleMoveAllSubmit(e) {
    e.preventDefault();
    if (!moveAllTargetListId || submittingMenuAction || !onMoveAllCards) return;
    setSubmittingMenuAction(true);
    try {
      await onMoveAllCards(list._id, moveAllTargetListId);
      setMenuOpen(false);
      setMenuSubview('main');
    } finally {
      setSubmittingMenuAction(false);
    }
  }

  async function handleSort(mode) {
    if (!onSortListCards) return;
    await onSortListCards(list._id, mode);
    setMenuOpen(false);
    setMenuSubview('main');
  }

  const displayCount =
    totalUnfilteredCount !== undefined && totalUnfilteredCount !== cards.length
      ? `${cards.length}/${totalUnfilteredCount}`
      : cards.length;

  const listBg = LIST_COLOR_VAR_MAP[list.color || 'default'] || 'var(--tb-bg-list)';
  const subviewTitles = {
    main: 'List actions',
    copy: 'Copy list',
    move: 'Move list',
    moveAll: 'Move all cards in list',
    sort: 'Sort list',
  };

  if (list.isCollapsed) {
    return (
      <div
        ref={columnProvided?.innerRef}
        {...columnProvided?.draggableProps}
        {...columnProvided?.dragHandleProps}
        className={styles.collapsedColumn}
        style={{ backgroundColor: listBg }}
        role="region"
        aria-label={`${list.title} (collapsed)`}
        onClick={() => onToggleCollapse(list._id, false)}
      >
        <button
          type="button"
          className={styles.iconBtn}
          aria-label={`Expand ${list.title}`}
          title="Expand list"
          onClick={(e) => {
            e.stopPropagation();
            onToggleCollapse(list._id, false);
          }}
        >
          <ChevronsRight size={15} />
        </button>

        <div className={styles.collapsedTitleWrap}>
          <span>{list.title}</span>
          <span className={styles.collapsedCount}>{displayCount}</span>
        </div>
      </div>
    );
  }

  return (
    <section
      ref={columnProvided?.innerRef}
      {...columnProvided?.draggableProps}
      style={{
        ...columnProvided?.draggableProps?.style,
        backgroundColor: listBg,
      }}
      className={`${styles.column} ${columnSnapshot?.isDragging ? styles.columnDragging : ''} ${
        isPinned ? styles.columnPinned : ''
      }`}
      aria-label={list.title}
    >
      <div className={styles.header}>
        <span
          className={styles.dragGrip}
          {...columnProvided?.dragHandleProps}
          aria-label={`Drag to reorder ${list.title}`}
          title="Drag list"
        >
          <GripVertical size={14} aria-hidden="true" />
        </span>

        {editing ? (
          <input
            ref={inputRef}
            type="text"
            className={styles.titleInput}
            aria-label="Edit list title"
            value={draftTitle}
            maxLength={120}
            onChange={(e) => setDraftTitle(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename();
              if (e.key === 'Escape') {
                setDraftTitle(list.title);
                setEditing(false);
              }
            }}
          />
        ) : (
          <button
            type="button"
            className={styles.titleBtn}
            onClick={() => setEditing(true)}
            title="Click to rename list"
          >
            {list.title}
          </button>
        )}

        <div className={styles.headerRight} ref={menuRef}>
          {isPinned && (
            <span className={styles.statusIcon} title="Pinned list" aria-label="Pinned">
              <Pin size={12} />
            </span>
          )}
          {isWatched && (
            <span className={styles.statusIcon} title="Watching list" aria-label="Watching">
              <Eye size={13} />
            </span>
          )}
          <span className={styles.countBadge} aria-label={`${cards.length} cards`}>
            {displayCount}
          </span>

          <button
            type="button"
            className={styles.iconBtn}
            aria-label={`Collapse ${list.title}`}
            title="Collapse list"
            onClick={() => onToggleCollapse(list._id, true)}
          >
            <ChevronsLeft size={15} />
          </button>

          <button
            type="button"
            className={styles.iconBtn}
            aria-label={`List actions for ${list.title}`}
            aria-expanded={menuOpen}
            onClick={openMenu}
          >
            <MoreHorizontal size={15} />
          </button>

          {menuOpen && (
            <div className={styles.menuPopover} role="dialog" aria-label="List actions">
              <div className={styles.menuHeaderRow}>
                {menuSubview !== 'main' ? (
                  <button
                    type="button"
                    className={styles.menuHeaderBtn}
                    aria-label="Back to list actions"
                    onClick={() => setMenuSubview('main')}
                  >
                    <ChevronLeft size={15} />
                  </button>
                ) : (
                  <span className={styles.menuHeaderSpacer} />
                )}
                <span className={styles.menuHeaderTitle}>{subviewTitles[menuSubview]}</span>
                <button
                  type="button"
                  className={styles.menuHeaderBtn}
                  aria-label="Close list actions"
                  onClick={() => {
                    setMenuOpen(false);
                    setMenuSubview('main');
                  }}
                >
                  <X size={15} />
                </button>
              </div>

              {menuSubview === 'main' && (
                <div className={styles.menuScrollBody}>
                  <button
                    type="button"
                    className={styles.menuItem}
                    onClick={() => {
                      setMenuOpen(false);
                      setAddingCard(true);
                    }}
                  >
                    <Plus size={14} aria-hidden="true" />
                    <span>Add card</span>
                  </button>

                  <button
                    type="button"
                    className={styles.menuItem}
                    onClick={() => {
                      setMenuOpen(false);
                      setEditing(true);
                    }}
                  >
                    <Pencil size={14} aria-hidden="true" />
                    <span>Rename list</span>
                  </button>

                  <button
                    type="button"
                    className={styles.menuItem}
                    onClick={() => setMenuSubview('copy')}
                  >
                    <Copy size={14} aria-hidden="true" />
                    <span>Copy list</span>
                  </button>

                  <button
                    type="button"
                    className={styles.menuItem}
                    onClick={() => setMenuSubview('move')}
                  >
                    <ArrowRight size={14} aria-hidden="true" />
                    <span>Move list</span>
                  </button>

                  <button
                    type="button"
                    className={styles.menuItem}
                    disabled={cards.length === 0 || allLists.length < 2}
                    onClick={() => setMenuSubview('moveAll')}
                  >
                    <ArrowLeft size={14} aria-hidden="true" />
                    <span>Move all cards in this list</span>
                  </button>

                  <button
                    type="button"
                    className={styles.menuItem}
                    disabled={cards.length < 2}
                    onClick={() => setMenuSubview('sort')}
                  >
                    <ArrowUpDown size={14} aria-hidden="true" />
                    <span>Sort by...</span>
                  </button>

                  <button
                    type="button"
                    className={styles.menuItem}
                    onClick={() => onTogglePinList?.(list._id)}
                  >
                    <Pin size={14} aria-hidden="true" />
                    <span>{isPinned ? 'Unpin list' : 'Pin list'}</span>
                    {isPinned && <Check size={13} className={styles.menuRightCheck} />}
                  </button>

                  <button
                    type="button"
                    className={styles.menuItem}
                    onClick={() => onToggleWatchList?.(list._id)}
                  >
                    <Eye size={14} aria-hidden="true" />
                    <span>Watch</span>
                    {isWatched && <Check size={13} className={styles.menuRightCheck} />}
                  </button>

                  <div className={styles.menuDivider} />

                  <button
                    type="button"
                    className={styles.accordionTrigger}
                    aria-expanded={colorExpanded}
                    onClick={() => setColorExpanded((p) => !p)}
                  >
                    <span>Change list color</span>
                    {colorExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>

                  {colorExpanded && (
                    <div className={styles.colorSection}>
                      <div className={styles.colorGrid}>
                        {LIST_COLOR_OPTIONS.map((opt) => {
                          const selected = (list.color || 'default') === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              aria-label={`Set list color ${opt.label}`}
                              title={opt.label}
                              className={`${styles.colorSwatch} ${
                                selected ? styles.colorSwatchActive : ''
                              }`}
                              style={{ backgroundColor: opt.swatch }}
                              onClick={() => onChangeListColor(list._id, opt.id)}
                            >
                              {selected && <Check size={12} color="#172B4D" strokeWidth={3} />}
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        className={styles.removeColorBtn}
                        disabled={(list.color || 'default') === 'default'}
                        onClick={() => onChangeListColor(list._id, 'default')}
                      >
                        <X size={13} />
                        <span>Remove color</span>
                      </button>
                    </div>
                  )}

                  <div className={styles.menuDivider} />

                  <button
                    type="button"
                    className={styles.accordionTrigger}
                    aria-expanded={autoExpanded}
                    onClick={() => setAutoExpanded((p) => !p)}
                  >
                    <span>Automation</span>
                    {autoExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>

                  {autoExpanded && (
                    <div className={styles.autoList}>
                      <button
                        type="button"
                        className={styles.menuItem}
                        onClick={() => {
                          setMenuOpen(false);
                          onOpenListAutomation?.(list.title, 'card_created_in_list');
                        }}
                      >
                        <Zap size={13} aria-hidden="true" />
                        <span>When a card is added to the list</span>
                      </button>
                      <button
                        type="button"
                        className={styles.menuItem}
                        onClick={() => {
                          setMenuOpen(false);
                          onOpenListAutomation?.(list.title, 'card_moved_to_list');
                        }}
                      >
                        <Zap size={13} aria-hidden="true" />
                        <span>When a card is moved into the list</span>
                      </button>
                      <button
                        type="button"
                        className={styles.menuItem}
                        onClick={() => {
                          setMenuOpen(false);
                          onOpenListAutomation?.(list.title, 'card_created_in_list');
                        }}
                      >
                        <span>Create a rule</span>
                      </button>
                    </div>
                  )}

                  <div className={styles.menuDivider} />

                  <button
                    type="button"
                    className={styles.menuItem}
                    onClick={() => {
                      setMenuOpen(false);
                      onArchiveList(list._id);
                    }}
                  >
                    <Archive size={14} aria-hidden="true" />
                    <span>Archive this list</span>
                  </button>
                </div>
              )}

              {menuSubview === 'copy' && (
                <form className={styles.subviewForm} onSubmit={handleCopyListSubmit}>
                  <label className={styles.subviewLabel}>
                    Name
                    <input
                      type="text"
                      className={styles.subviewInput}
                      value={copyListTitle}
                      maxLength={120}
                      onChange={(e) => setCopyListTitle(e.target.value)}
                      autoFocus
                    />
                  </label>
                  <button
                    type="submit"
                    className={styles.subviewBtn}
                    disabled={!copyListTitle.trim() || submittingMenuAction}
                  >
                    {submittingMenuAction ? 'Copying...' : 'Create list'}
                  </button>
                </form>
              )}

              {menuSubview === 'move' && (
                <form className={styles.subviewForm} onSubmit={handleMoveListSubmit}>
                  <div className={styles.quickMoveRow}>
                    <button
                      type="button"
                      className={styles.quickMoveBtn}
                      disabled={submittingMenuAction || index <= 0}
                      onClick={async () => {
                        setSubmittingMenuAction(true);
                        try {
                          await onReorderList(list._id, index - 1);
                          setMenuOpen(false);
                          setMenuSubview('main');
                        } finally {
                          setSubmittingMenuAction(false);
                        }
                      }}
                    >
                      <ArrowLeft size={14} aria-hidden="true" />
                      <span>Move left</span>
                    </button>
                    <button
                      type="button"
                      className={styles.quickMoveBtn}
                      disabled={submittingMenuAction || index >= totalLists - 1}
                      onClick={async () => {
                        setSubmittingMenuAction(true);
                        try {
                          await onReorderList(list._id, index + 1);
                          setMenuOpen(false);
                          setMenuSubview('main');
                        } finally {
                          setSubmittingMenuAction(false);
                        }
                      }}
                    >
                      <span>Move right</span>
                      <ArrowRight size={14} aria-hidden="true" />
                    </button>
                  </div>
                  <label className={styles.subviewLabel}>
                    Position
                    <select
                      className={styles.subviewSelect}
                      value={moveTargetIdx}
                      onChange={(e) => setMoveTargetIdx(Number(e.target.value))}
                    >
                      {Array.from({ length: totalLists }, (_, i) => (
                        <option key={i} value={i}>
                          {i + 1} {i === index ? '(current)' : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="submit"
                    className={styles.subviewBtn}
                    disabled={submittingMenuAction || Number(moveTargetIdx) === index}
                  >
                    {submittingMenuAction ? 'Moving...' : 'Move'}
                  </button>
                </form>
              )}

              {menuSubview === 'moveAll' && (
                <form className={styles.subviewForm} onSubmit={handleMoveAllSubmit}>
                  <label className={styles.subviewLabel}>
                    Destination list
                    <select
                      className={styles.subviewSelect}
                      value={moveAllTargetListId}
                      onChange={(e) => setMoveAllTargetListId(e.target.value)}
                    >
                      {allLists
                        .filter((l) => l._id !== list._id)
                        .map((l) => (
                          <option key={l._id} value={l._id}>
                            {l.title}
                          </option>
                        ))}
                    </select>
                  </label>
                  <button
                    type="submit"
                    className={styles.subviewBtn}
                    disabled={!moveAllTargetListId || submittingMenuAction}
                  >
                    {submittingMenuAction ? 'Moving...' : `Move ${cards.length} cards`}
                  </button>
                </form>
              )}

              {menuSubview === 'sort' && (
                <div className={styles.menuScrollBody}>
                  <button
                    type="button"
                    className={styles.menuItem}
                    onClick={() => handleSort('created_desc')}
                  >
                    Date created (newest first)
                  </button>
                  <button
                    type="button"
                    className={styles.menuItem}
                    onClick={() => handleSort('created_asc')}
                  >
                    Date created (oldest first)
                  </button>
                  <button
                    type="button"
                    className={styles.menuItem}
                    onClick={() => handleSort('title_asc')}
                  >
                    Card name (alphabetically)
                  </button>
                  <button
                    type="button"
                    className={styles.menuItem}
                    onClick={() => handleSort('due_asc')}
                  >
                    Due date (soonest first)
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <Droppable droppableId={`list-${list._id}`} type="CARD" isDropDisabled={dragDisabled}>
        {(dropProvided, dropSnapshot) => (
          <div
            ref={dropProvided.innerRef}
            {...dropProvided.droppableProps}
            className={`${styles.cardsContainer} ${
              dropSnapshot.isDraggingOver ? styles.cardsDraggingOver : ''
            }`}
          >
            {cards.map((card, cardIndex) => (
              <Draggable
                key={card._id}
                draggableId={`card-${card._id}`}
                index={cardIndex}
                isDragDisabled={dragDisabled}
              >
                {(cardProvided, cardSnapshot) => (
                  <CardItem
                    card={card}
                    provided={cardProvided}
                    snapshot={cardSnapshot}
                    labelsExpanded={labelsExpanded}
                    onToggleLabelsExpanded={onToggleLabelsExpanded}
                    onToggleCompleted={onToggleCardCompleted}
                    onOpenCard={onOpenCard}
                    onQuickEditCard={onQuickEditCard}
                  />
                )}
              </Draggable>
            ))}
            {dropProvided.placeholder}
          </div>
        )}
      </Droppable>

      <div className={styles.footer} ref={templateRef}>
        {addingCard ? (
          <form
            className={styles.composer}
            onSubmit={(e) => {
              e.preventDefault();
              submitNewCard();
            }}
          >
            <textarea
              ref={composerRef}
              className={styles.composerTextarea}
              placeholder="Enter a title or paste a link"
              aria-label={`New card title for ${list.title}`}
              rows={2}
              maxLength={1000}
              value={cardTitle}
              onChange={(e) => setCardTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  submitNewCard();
                } else if (e.key === 'Escape') {
                  setAddingCard(false);
                  setCardTitle('');
                }
              }}
            />
            <div className={styles.composerActions}>
              <button
                type="submit"
                className={styles.composerSubmit}
                disabled={!cardTitle.trim() || submittingCard}
              >
                {submittingCard ? 'Adding...' : 'Add card'}
              </button>
              <button
                type="button"
                className={styles.composerCancel}
                aria-label="Cancel adding card"
                onClick={() => {
                  setAddingCard(false);
                  setCardTitle('');
                }}
              >
                <X size={18} />
              </button>
            </div>
          </form>
        ) : (
          <div className={styles.footerRow}>
            <button
              type="button"
              className={styles.addCardBtn}
              onClick={() => setAddingCard(true)}
            >
              <Plus size={15} aria-hidden="true" />
              <span>Add a card</span>
            </button>

            <button
              type="button"
              className={styles.templateBtn}
              title="Create card from template"
              aria-label={`Create card from template in ${list.title}`}
              aria-expanded={templateMenuOpen}
              onClick={() => setTemplateMenuOpen((prev) => !prev)}
            >
              <LayoutTemplate size={15} />
            </button>

            {templateMenuOpen && (
              <div className={styles.templateMenu} role="menu" aria-label="Card templates">
                <div className={styles.menuHeader}>Card templates</div>
                {CARD_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    role="menuitem"
                    className={styles.menuItem}
                    onClick={() => handleInsertTemplate(tpl)}
                  >
                    <LayoutTemplate size={14} aria-hidden="true" />
                    <span>{tpl.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
