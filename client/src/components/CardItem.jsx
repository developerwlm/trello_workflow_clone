import { AlignLeft, Check, CheckSquare, Clock, Paperclip, Pencil } from 'lucide-react';
import useAuth from '../hooks/useAuth';
import { getInitials } from '../utils/boardThemes';
import {
  formatShortDueDate,
  getChecklistProgress,
  getDueStatus,
  LABEL_COLOR_MAP,
} from '../utils/cardHelpers';
import styles from './CardItem.module.css';

export default function CardItem({
  card,
  provided,
  snapshot,
  labelsExpanded,
  onToggleLabelsExpanded,
  onToggleCompleted,
  onOpenCard,
  onQuickEditCard,
}) {
  const dueStatus = getDueStatus(card.dueDate, card.isCompleted);
  const checklistStats = getChecklistProgress(card.checklist);
  const hasDescription = Boolean(card.description && card.description.trim());
  const attachmentCount = card.attachments?.length || 0;
  const members = card.members || [];
  const hasBadges =
    dueStatus || hasDescription || attachmentCount > 0 || checklistStats.total > 0 || members.length > 0;

  let dueClass = '';
  if (dueStatus === 'completed') dueClass = styles.dueCompleted;
  else if (dueStatus === 'overdue') dueClass = styles.dueOverdue;
  else if (dueStatus === 'due_soon') dueClass = styles.dueSoon;

  const isChecklistDone =
    checklistStats.total > 0 && checklistStats.completed === checklistStats.total;

  const { user } = useAuth();
  const colorblindMode = Boolean(user?.preferences?.colorblindMode);
  const coverMeta = card.coverColor ? LABEL_COLOR_MAP[card.coverColor] : null;

  return (
    <div
      ref={provided.innerRef}
      {...provided.draggableProps}
      {...provided.dragHandleProps}
      className={styles.cardOuter}
      data-card-id={card._id}
      onClick={() => onOpenCard(card)}
      onContextMenu={(e) => {
        if (!onQuickEditCard) return;
        e.preventDefault();
        e.stopPropagation();
        const surface = e.currentTarget.querySelector(`.${styles.cardSurface}`) || e.currentTarget;
        onQuickEditCard(card, surface.getBoundingClientRect());
      }}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          onOpenCard(card);
        }
      }}
    >
      <div
        className={`${styles.cardSurface} ${coverMeta ? styles.cardWithCover : ''} ${
          snapshot?.isDragging ? styles.cardDragging : ''
        }`}
      >
        {onQuickEditCard && (
          <button
            type="button"
            className={styles.quickEditBtn}
            aria-label={`Quick edit ${card.title}`}
            title="Quick edit card"
            onClick={(e) => {
              e.stopPropagation();
              const surface = e.currentTarget.closest(`.${styles.cardSurface}`);
              if (surface) {
                onQuickEditCard(card, surface.getBoundingClientRect());
              }
            }}
          >
            <Pencil size={13} />
          </button>
        )}
        {coverMeta && (
          <div
            className={styles.coverStrip}
            style={{ backgroundColor: coverMeta.bg }}
            aria-hidden="true"
          />
        )}
        {card.labels && card.labels.length > 0 && (
          <div className={styles.labelsRow}>
            {card.labels.map((label, idx) => {
              const colorMeta = LABEL_COLOR_MAP[label.color] || LABEL_COLOR_MAP.blue;
              const text = label.name || colorMeta.defaultName;
              return (
                <button
                  key={`${label.color}-${idx}`}
                  type="button"
                  className={`${styles.labelPill} ${
                    labelsExpanded || colorblindMode
                      ? styles.labelExpanded
                      : styles.labelCompact
                  }`}
                  style={{
                    backgroundColor: colorMeta.bg,
                    color: colorMeta.text,
                  }}
                  title={`${text} — click to toggle label names`}
                  aria-label={`Label: ${text}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleLabelsExpanded();
                  }}
                >
                  {colorblindMode ? `${colorMeta.symbol}${labelsExpanded ? ` ${text}` : ''}` : labelsExpanded ? text : ''}
                </button>
              );
            })}
          </div>
        )}

        <div className={styles.titleRow}>
          <button
            type="button"
            className={`${styles.completeToggle} ${
              card.isCompleted ? `${styles.completeToggleVisible} ${styles.completeToggleChecked}` : ''
            }`}
            aria-label={card.isCompleted ? 'Mark card incomplete' : 'Mark card complete'}
            aria-pressed={Boolean(card.isCompleted)}
            onClick={(e) => {
              e.stopPropagation();
              onToggleCompleted(card);
            }}
          >
            {card.isCompleted && <Check size={10} strokeWidth={3} />}
          </button>
          <span className={`${styles.title} ${card.isCompleted ? styles.titleCompleted : ''}`}>
            {card.title}
          </span>
        </div>

        {hasBadges && (
          <div className={styles.metaRow}>
            <div className={styles.badges}>
              {dueStatus && (
                <span className={`${styles.badge} ${dueClass}`}>
                  <Clock size={12} aria-hidden="true" />
                  <span>{formatShortDueDate(card.dueDate)}</span>
                </span>
              )}

              {hasDescription && (
                <span className={styles.badge} title="This card has a description">
                  <AlignLeft size={13} aria-label="Has description" />
                </span>
              )}

              {attachmentCount > 0 && (
                <span className={styles.badge} title={`${attachmentCount} attachments`}>
                  <Paperclip size={12} aria-hidden="true" />
                  <span>{attachmentCount}</span>
                </span>
              )}

              {checklistStats.total > 0 && (
                <span
                  className={`${styles.badge} ${isChecklistDone ? styles.checklistComplete : ''}`}
                  title="Checklist progress"
                >
                  <CheckSquare size={12} aria-hidden="true" />
                  <span>
                    {checklistStats.completed}/{checklistStats.total}
                  </span>
                </span>
              )}
            </div>

            {members.length > 0 && (
              <div className={styles.membersRow}>
                {members.map((m) => (
                  <span key={m._id} className={styles.memberAvatar} title={m.name}>
                    {m.avatarUrl ? (
                      <img src={m.avatarUrl} alt={m.name} className={styles.memberImg} />
                    ) : (
                      getInitials(m.name)
                    )}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
