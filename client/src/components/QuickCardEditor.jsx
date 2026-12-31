import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArrowRight,
  Check,
  Clock,
  Copy,
  CreditCard,
  Image,
  Link2,
  Tag,
  Users,
  X,
} from 'lucide-react';
import { getInitials } from '../utils/boardThemes';
import {
  formatShortDueDate,
  getChecklistProgress,
  getDueStatus,
  LABEL_COLORS,
  LABEL_COLOR_MAP,
} from '../utils/cardHelpers';
import { DatesPopover, LabelsPopover, MembersPopover } from './CardModalPopovers';
import styles from './QuickCardEditor.module.css';

export default function QuickCardEditor({
  card,
  anchorRect,
  board,
  lists,
  cardsByList,
  onClose,
  onOpenFullCard,
  onSaveTitle,
  onToggleLabel,
  onRenameBoardLabel,
  onToggleMember,
  onChangeCoverColor,
  onSaveDueDate,
  onRemoveDueDate,
  onMoveCard,
  onCopyCard,
  onCopyLink,
  onArchiveCard,
}) {
  const [draftTitle, setDraftTitle] = useState(card?.title || '');
  const [saving, setSaving] = useState(false);
  const [activeSubPopover, setActiveSubPopover] = useState(null); // 'labels' | 'members' | 'cover' | 'dates' | 'move' | 'copy'

  // Move state
  const [moveListId, setMoveListId] = useState(card?.list || lists[0]?._id || '');
  const [moveIndex, setMoveIndex] = useState(0);

  // Copy state
  const [copyTitle, setCopyTitle] = useState(card?.title || '');
  const [copyListId, setCopyListId] = useState(card?.list || lists[0]?._id || '');
  const [copying, setCopying] = useState(false);

  const textareaRef = useRef(null);
  const prevCardIdRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!card?._id) {
      prevCardIdRef.current = null;
      return undefined;
    }
    if (prevCardIdRef.current === card._id) {
      return undefined;
    }
    prevCardIdRef.current = card._id;
    setDraftTitle(card.title);
    setCopyTitle(`${card.title} (copy)`);
    setMoveListId(card.list);
    setCopyListId(card.list);
    setActiveSubPopover(null);
    const t = setTimeout(() => {
      textareaRef.current?.focus();
      textareaRef.current?.select();
    }, 10);
    return () => clearTimeout(t);
  }, [card]);

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        if (activeSubPopover) {
          setActiveSubPopover(null);
        } else {
          onCloseRef.current();
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeSubPopover]);

  if (!card || !anchorRect) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const cardWidth = Math.min(Math.max(anchorRect.width || 256, 240), 276);
  const left = Math.max(12, Math.min(anchorRect.left, vw - cardWidth - 12));
  const bottomMargin = vw <= 600 ? 340 : 220;
  const top = Math.max(12, Math.min(anchorRect.top, Math.max(12, vh - bottomMargin)));
  const flipActionsLeft = left + cardWidth + 196 > vw;

  const targetMoveListCards = cardsByList?.get(moveListId) || [];
  const maxMovePosition =
    moveListId === card.list
      ? Math.max(0, targetMoveListCards.length - 1)
      : targetMoveListCards.length;

  const dueStatus = getDueStatus(card.dueDate, card.isCompleted);
  const checklistStats = getChecklistProgress(card.checklist);
  const coverMeta = card.coverColor ? LABEL_COLOR_MAP[card.coverColor] : null;

  async function handleSave(e) {
    e.preventDefault();
    const trimmed = draftTitle.trim();
    if (!trimmed || saving) return;
    if (trimmed === card.title) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      await onSaveTitle(card._id, trimmed);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmMove(e) {
    e.preventDefault();
    await onMoveCard(card._id, moveListId, Number(moveIndex));
    onClose();
  }

  async function handleConfirmCopy(e) {
    e.preventDefault();
    const trimmed = copyTitle.trim();
    if (!trimmed || copying) return;
    setCopying(true);
    try {
      await onCopyCard(card, { title: trimmed, listId: copyListId });
      onClose();
    } finally {
      setCopying(false);
    }
  }

  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className={styles.anchorBox}
        style={{ top, left, width: cardWidth }}
        role="dialog"
        aria-modal="true"
        aria-label="Quick edit card"
      >
        <form className={styles.editorCol} onSubmit={handleSave}>
          <div className={styles.cardEditorSurface}>
            {coverMeta && (
              <div
                className={styles.coverStrip}
                style={{ backgroundColor: coverMeta.bg }}
                aria-hidden="true"
              />
            )}

            {card.labels && card.labels.length > 0 && (
              <div className={styles.labelsRow}>
                {card.labels.map((l, idx) => {
                  const meta = LABEL_COLOR_MAP[l.color] || LABEL_COLOR_MAP.blue;
                  return (
                    <span
                      key={`${l.color}-${idx}`}
                      className={styles.labelChip}
                      style={{ backgroundColor: meta.bg }}
                      title={l.name || meta.defaultName}
                    />
                  );
                })}
              </div>
            )}

            <textarea
              ref={textareaRef}
              className={styles.titleTextarea}
              rows={3}
              maxLength={1000}
              aria-label="Edit card title"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSave(e);
                }
              }}
            />

            {(dueStatus || checklistStats.total > 0 || (card.members || []).length > 0) && (
              <div className={styles.badgesRow}>
                <div className={styles.badgesLeft}>
                  {dueStatus && (
                    <span className={styles.miniBadge}>
                      <Clock size={11} />
                      <span>{formatShortDueDate(card.dueDate)}</span>
                    </span>
                  )}
                  {checklistStats.total > 0 && (
                    <span className={styles.miniBadge}>
                      {checklistStats.completed}/{checklistStats.total}
                    </span>
                  )}
                </div>
                {(card.members || []).length > 0 && (
                  <div className={styles.avatars}>
                    {card.members.map((m) => (
                      <span key={m._id} className={styles.avatar}>
                        {getInitials(m.name)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="submit"
            className={styles.saveBtn}
            disabled={!draftTitle.trim() || saving}
          >
            {saving ? 'Saving...' : 'Save'}
          </button>
        </form>

        <div
          className={`${styles.actionsRail} ${
            flipActionsLeft ? styles.actionsRailLeft : styles.actionsRailRight
          }`}
        >
          <button
            type="button"
            className={styles.actionPill}
            onClick={() => {
              onClose();
              onOpenFullCard(card);
            }}
          >
            <CreditCard size={14} aria-hidden="true" />
            <span>Open card</span>
          </button>

          <div className={styles.pillWrapper}>
            <button
              type="button"
              className={styles.actionPill}
              onClick={() => setActiveSubPopover((p) => (p === 'labels' ? null : 'labels'))}
            >
              <Tag size={14} aria-hidden="true" />
              <span>Edit labels</span>
            </button>
            {activeSubPopover === 'labels' && (
              <div className={styles.subPopoverAnchor}>
                <LabelsPopover
                  card={card}
                  board={board}
                  onClose={() => setActiveSubPopover(null)}
                  onToggleLabel={(color, name) => onToggleLabel(card, color, name)}
                  onRenameBoardLabel={onRenameBoardLabel}
                />
              </div>
            )}
          </div>

          <div className={styles.pillWrapper}>
            <button
              type="button"
              className={styles.actionPill}
              onClick={() => setActiveSubPopover((p) => (p === 'members' ? null : 'members'))}
            >
              <Users size={14} aria-hidden="true" />
              <span>Change members</span>
            </button>
            {activeSubPopover === 'members' && (
              <div className={styles.subPopoverAnchor}>
                <MembersPopover
                  card={card}
                  board={board}
                  onClose={() => setActiveSubPopover(null)}
                  onToggleMember={(memberId) => onToggleMember(card, memberId)}
                />
              </div>
            )}
          </div>

          <div className={styles.pillWrapper}>
            <button
              type="button"
              className={styles.actionPill}
              onClick={() => setActiveSubPopover((p) => (p === 'cover' ? null : 'cover'))}
            >
              <Image size={14} aria-hidden="true" />
              <span>Change cover</span>
            </button>
            {activeSubPopover === 'cover' && (
              <div className={styles.inlinePopover} role="dialog" aria-label="Card cover">
                <div className={styles.inlinePopHeader}>
                  <span>Cover</span>
                  <button
                    type="button"
                    className={styles.inlinePopClose}
                    onClick={() => setActiveSubPopover(null)}
                    aria-label="Close cover picker"
                  >
                    <X size={14} />
                  </button>
                </div>
                <div className={styles.coverGrid}>
                  {LABEL_COLORS.map((color) => {
                    const meta = LABEL_COLOR_MAP[color];
                    const selected = card.coverColor === color;
                    return (
                      <button
                        key={color}
                        type="button"
                        aria-label={`Set ${meta.defaultName} cover`}
                        className={`${styles.coverSwatch} ${
                          selected ? styles.coverSwatchSelected : ''
                        }`}
                        style={{ backgroundColor: meta.bg }}
                        onClick={() => {
                          onChangeCoverColor(card._id, selected ? null : color);
                          setActiveSubPopover(null);
                        }}
                      >
                        {selected && <Check size={14} color={meta.text} strokeWidth={3} />}
                      </button>
                    );
                  })}
                </div>
                {card.coverColor && (
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    onClick={() => {
                      onChangeCoverColor(card._id, null);
                      setActiveSubPopover(null);
                    }}
                  >
                    Remove cover
                  </button>
                )}
              </div>
            )}
          </div>

          <div className={styles.pillWrapper}>
            <button
              type="button"
              className={styles.actionPill}
              onClick={() => setActiveSubPopover((p) => (p === 'dates' ? null : 'dates'))}
            >
              <Clock size={14} aria-hidden="true" />
              <span>Edit dates</span>
            </button>
            {activeSubPopover === 'dates' && (
              <div className={styles.subPopoverAnchor}>
                <DatesPopover
                  card={card}
                  onClose={() => setActiveSubPopover(null)}
                  onSaveDueDate={(iso, rem) => onSaveDueDate(card._id, iso, rem)}
                  onRemoveDueDate={() => onRemoveDueDate(card._id)}
                />
              </div>
            )}
          </div>

          <div className={styles.pillWrapper}>
            <button
              type="button"
              className={styles.actionPill}
              onClick={() => setActiveSubPopover((p) => (p === 'move' ? null : 'move'))}
            >
              <ArrowRight size={14} aria-hidden="true" />
              <span>Move</span>
            </button>
            {activeSubPopover === 'move' && (
              <div className={styles.inlinePopover} role="dialog" aria-label="Move card">
                <div className={styles.inlinePopHeader}>
                  <span>Move card</span>
                  <button
                    type="button"
                    className={styles.inlinePopClose}
                    onClick={() => setActiveSubPopover(null)}
                    aria-label="Close move popover"
                  >
                    <X size={14} />
                  </button>
                </div>
                <form className={styles.inlineForm} onSubmit={handleConfirmMove}>
                  <label className={styles.fieldLabel}>
                    List
                    <select
                      className={styles.fieldControl}
                      value={moveListId}
                      onChange={(e) => {
                        setMoveListId(e.target.value);
                        setMoveIndex(0);
                      }}
                    >
                      {lists.map((l) => (
                        <option key={l._id} value={l._id}>
                          {l.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={styles.fieldLabel}>
                    Position
                    <select
                      className={styles.fieldControl}
                      value={moveIndex}
                      onChange={(e) => setMoveIndex(Number(e.target.value))}
                    >
                      {Array.from({ length: maxMovePosition + 1 }, (_, i) => (
                        <option key={i} value={i}>
                          {i + 1}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button type="submit" className={styles.primaryBtn}>
                    Move
                  </button>
                </form>
              </div>
            )}
          </div>

          <div className={styles.pillWrapper}>
            <button
              type="button"
              className={styles.actionPill}
              onClick={() => setActiveSubPopover((p) => (p === 'copy' ? null : 'copy'))}
            >
              <Copy size={14} aria-hidden="true" />
              <span>Copy card</span>
            </button>
            {activeSubPopover === 'copy' && (
              <div className={styles.inlinePopover} role="dialog" aria-label="Copy card">
                <div className={styles.inlinePopHeader}>
                  <span>Copy card</span>
                  <button
                    type="button"
                    className={styles.inlinePopClose}
                    onClick={() => setActiveSubPopover(null)}
                    aria-label="Close copy popover"
                  >
                    <X size={14} />
                  </button>
                </div>
                <form className={styles.inlineForm} onSubmit={handleConfirmCopy}>
                  <label className={styles.fieldLabel}>
                    Title
                    <textarea
                      className={styles.fieldTextarea}
                      rows={2}
                      value={copyTitle}
                      onChange={(e) => setCopyTitle(e.target.value)}
                      autoFocus
                    />
                  </label>
                  <label className={styles.fieldLabel}>
                    Copy to list
                    <select
                      className={styles.fieldControl}
                      value={copyListId}
                      onChange={(e) => setCopyListId(e.target.value)}
                    >
                      {lists.map((l) => (
                        <option key={l._id} value={l._id}>
                          {l.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="submit"
                    className={styles.primaryBtn}
                    disabled={!copyTitle.trim() || copying}
                  >
                    {copying ? 'Copying...' : 'Create card'}
                  </button>
                </form>
              </div>
            )}
          </div>

          <button
            type="button"
            className={styles.actionPill}
            onClick={() => {
              onCopyLink(card);
              onClose();
            }}
          >
            <Link2 size={14} aria-hidden="true" />
            <span>Copy link</span>
          </button>

          <button
            type="button"
            className={styles.actionPill}
            onClick={async () => {
              await onArchiveCard(card);
              onClose();
            }}
          >
            <Archive size={14} aria-hidden="true" />
            <span>Archive</span>
          </button>
        </div>
      </div>
    </div>
  );
}
