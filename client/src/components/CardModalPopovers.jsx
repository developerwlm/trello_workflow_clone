import { useState } from 'react';
import { Check, Pencil, X } from 'lucide-react';
import { getInitials } from '../utils/boardThemes';
import { LABEL_COLORS, LABEL_COLOR_MAP } from '../utils/cardHelpers';
import styles from './CardModalPopovers.module.css';

const REMINDER_OPTIONS = [
  'None',
  'At time of due date',
  '5 Minutes before',
  '10 Minutes before',
  '15 Minutes before',
  '1 Hour before',
  '2 Hours before',
  '1 Day before',
  '2 Days before',
  '1 Week before',
  '2 Weeks before',
];

function formatDateInputValue(dateVal) {
  const d = dateVal ? new Date(dateVal) : new Date(Date.now() + 24 * 60 * 60 * 1000);
  if (Number.isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatTimeInputValue(dateVal) {
  if (!dateVal) return '13:05';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '13:05';
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${min}`;
}

function parseFlexibleDateAndTime(dateStr, timeStr) {
  const rawDate = String(dateStr || '').trim();
  if (!rawDate) return null;

  let year;
  let month;
  let day;

  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(rawDate);
  const usMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(rawDate);

  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else if (usMatch) {
    month = Number(usMatch[1]);
    day = Number(usMatch[2]);
    year = Number(usMatch[3]);
  } else {
    return null;
  }

  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1970 || year > 2100) {
    return null;
  }

  const timeMatch = /^(\d{1,2}):(\d{2})$/.exec(String(timeStr || '13:05').trim());
  const hours = timeMatch ? Number(timeMatch[1]) : 13;
  const mins = timeMatch ? Number(timeMatch[2]) : 5;
  if (hours < 0 || hours > 23 || mins < 0 || mins > 59) {
    return null;
  }

  const candidate = new Date(year, month - 1, day, hours, mins, 0, 0);
  if (
    candidate.getFullYear() !== year ||
    candidate.getMonth() !== month - 1 ||
    candidate.getDate() !== day
  ) {
    return null;
  }

  return candidate;
}

export function LabelsPopover({ card, board, onClose, onToggleLabel, onRenameBoardLabel }) {
  const [search, setSearch] = useState('');
  const [editingColor, setEditingColor] = useState(null);
  const [draftName, setDraftName] = useState('');

  const boardLabelMap = new Map((board.labels || []).map((l) => [l.color, l.name]));
  const activeColors = new Set((card.labels || []).map((l) => l.color));

  const filteredColors = LABEL_COLORS.filter((color) => {
    const customName = boardLabelMap.get(color) || '';
    const defaultName = LABEL_COLOR_MAP[color].defaultName;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return customName.toLowerCase().includes(q) || defaultName.toLowerCase().includes(q);
  });

  async function saveLabelName(e) {
    e.preventDefault();
    if (!editingColor) return;
    await onRenameBoardLabel(editingColor, draftName.trim());
    setEditingColor(null);
  }

  return (
    <div className={styles.popover} role="dialog" aria-label="Labels">
      <div className={styles.header}>
        <h3 className={styles.title}>Labels</h3>
        <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close">
          <X size={15} />
        </button>
      </div>

      {editingColor ? (
        <form onSubmit={saveLabelName}>
          <label htmlFor="edit-label-name" className={styles.label}>
            Label title ({LABEL_COLOR_MAP[editingColor].defaultName})
          </label>
          <input
            id="edit-label-name"
            type="text"
            className={styles.fieldInput}
            placeholder="e.g., Priority, Blocked, QA"
            maxLength={40}
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            autoFocus
          />
          <div className={styles.btnRow}>
            <button type="submit" className={styles.primaryBtn}>
              Save
            </button>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => setEditingColor(null)}
            >
              Back
            </button>
          </div>
        </form>
      ) : (
        <>
          <input
            type="search"
            className={styles.searchInput}
            placeholder="Search labels..."
            aria-label="Search labels"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoFocus
          />

          {filteredColors.length === 0 ? (
            <div className={styles.emptyText}>No labels match &ldquo;{search}&rdquo;</div>
          ) : (
            filteredColors.map((color) => {
              const meta = LABEL_COLOR_MAP[color];
              const labelName = boardLabelMap.get(color) || '';
              const isSelected = activeColors.has(color);

              return (
                <div key={color} className={styles.labelRow}>
                  <input
                    type="checkbox"
                    checked={isSelected}
                    aria-label={`Toggle ${labelName || meta.defaultName} label`}
                    onChange={() => onToggleLabel(color, labelName)}
                  />
                  <button
                    type="button"
                    className={styles.labelChipBtn}
                    style={{ backgroundColor: meta.bg, color: meta.text }}
                    onClick={() => onToggleLabel(color, labelName)}
                  >
                    <span>{labelName || meta.defaultName}</span>
                    {isSelected && <Check size={14} strokeWidth={3} />}
                  </button>
                  <button
                    type="button"
                    className={styles.editIconBtn}
                    aria-label={`Edit ${meta.defaultName} label name`}
                    onClick={() => {
                      setEditingColor(color);
                      setDraftName(labelName);
                    }}
                  >
                    <Pencil size={13} />
                  </button>
                </div>
              );
            })
          )}
        </>
      )}
    </div>
  );
}

export function DatesPopover({ card, onClose, onSaveDueDate, onRemoveDueDate }) {
  const [dateInput, setDateInput] = useState(() => formatDateInputValue(card.dueDate));
  const [timeInput, setTimeInput] = useState(() => formatTimeInputValue(card.dueDate));
  const [reminder, setReminder] = useState(card.dueReminder || '1 Day before');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSave(e) {
    e.preventDefault();
    setError('');
    const parsed = parseFlexibleDateAndTime(dateInput, timeInput);
    if (!parsed) {
      setError('Please enter a valid date (YYYY-MM-DD or MM/DD/YYYY) and time.');
      return;
    }

    setSaving(true);
    try {
      await onSaveDueDate(parsed.toISOString(), reminder);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function handleRemove() {
    setSaving(true);
    try {
      await onRemoveDueDate();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={styles.popover} role="dialog" aria-label="Dates">
      <div className={styles.header}>
        <h3 className={styles.title}>Dates</h3>
        <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close">
          <X size={15} />
        </button>
      </div>

      <form onSubmit={handleSave} noValidate>
        <div className={styles.twoCol}>
          <div>
            <label htmlFor="card-due-date" className={styles.label}>
              Due date
            </label>
            <input
              id="card-due-date"
              type="text"
              className={styles.fieldInput}
              placeholder="YYYY-MM-DD or MM/DD/YYYY"
              value={dateInput}
              onChange={(e) => {
                setDateInput(e.target.value);
                setError('');
              }}
              autoFocus
            />
          </div>

          <div>
            <label htmlFor="card-due-time" className={styles.label}>
              Time
            </label>
            <input
              id="card-due-time"
              type="text"
              className={styles.fieldInput}
              placeholder="13:05"
              value={timeInput}
              onChange={(e) => {
                setTimeInput(e.target.value);
                setError('');
              }}
            />
          </div>
        </div>

        <label htmlFor="card-due-picker" className={styles.label}>
          Calendar picker
        </label>
        <input
          id="card-due-picker"
          type="date"
          className={styles.fieldInput}
          value={/^\d{4}-\d{2}-\d{2}$/.test(dateInput) ? dateInput : ''}
          onChange={(e) => {
            if (e.target.value) {
              setDateInput(e.target.value);
              setError('');
            }
          }}
        />

        <label htmlFor="card-due-reminder" className={styles.label}>
          Set due date reminder
        </label>
        <select
          id="card-due-reminder"
          className={styles.selectInput}
          value={reminder}
          onChange={(e) => setReminder(e.target.value)}
        >
          {REMINDER_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>

        {error && (
          <div className={styles.error} role="alert">
            {error}
          </div>
        )}

        <div className={styles.btnRow}>
          <button type="submit" className={styles.primaryBtn} disabled={saving}>
            {saving ? 'Saving...' : 'Save'}
          </button>
          {card.dueDate && (
            <button
              type="button"
              className={styles.secondaryBtn}
              disabled={saving}
              onClick={handleRemove}
            >
              Remove
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

export function MembersPopover({ card, board, onClose, onToggleMember }) {
  const [search, setSearch] = useState('');
  const assignedIds = new Set((card.members || []).map((m) => m._id));

  const q = search.trim().toLowerCase();
  const filteredMembers = (board.members || []).filter((entry) => {
    const u = entry.user || {};
    if (!q) return true;
    return u.name?.toLowerCase().includes(q) || u.email?.toLowerCase().includes(q);
  });

  return (
    <div className={styles.popover} role="dialog" aria-label="Members">
      <div className={styles.header}>
        <h3 className={styles.title}>Members</h3>
        <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close">
          <X size={15} />
        </button>
      </div>

      <input
        type="search"
        className={styles.searchInput}
        placeholder="Search members"
        aria-label="Search members"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        autoFocus
      />

      {filteredMembers.length === 0 ? (
        <div className={styles.emptyText}>No results</div>
      ) : (
        filteredMembers.map((entry) => {
          const u = entry.user || {};
          const assigned = assignedIds.has(u._id);
          return (
            <button
              key={u._id}
              type="button"
              className={styles.memberBtn}
              onClick={() => onToggleMember(u._id)}
            >
              <span className={styles.memberLeft}>
                <span className={styles.avatar}>{getInitials(u.name)}</span>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {u.name}
                </span>
              </span>
              {assigned && <Check size={15} color="var(--tb-primary)" />}
            </button>
          );
        })
      )}
    </div>
  );
}

export function ChecklistPopover({ onClose, onCreateChecklist }) {
  const [title, setTitle] = useState('Checklist');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    try {
      await onCreateChecklist(trimmed);
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.popover} role="dialog" aria-label="Add checklist">
      <div className={styles.header}>
        <h3 className={styles.title}>Add checklist</h3>
        <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close">
          <X size={15} />
        </button>
      </div>

      <form onSubmit={handleSubmit}>
        <label htmlFor="checklist-title-input" className={styles.label}>
          Title
        </label>
        <input
          id="checklist-title-input"
          type="text"
          className={styles.fieldInput}
          value={title}
          maxLength={120}
          onChange={(e) => setTitle(e.target.value)}
          autoFocus
        />
        <button type="submit" className={styles.primaryBtn} disabled={!title.trim() || submitting}>
          {submitting ? 'Adding...' : 'Add'}
        </button>
      </form>
    </div>
  );
}

export function AttachmentPopover({ onClose, onAddAttachment }) {
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    const trimmedUrl = url.trim();
    try {
      const parsed = new URL(trimmedUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        setError('Only http:// and https:// links are allowed.');
        return;
      }
    } catch {
      setError('Please enter a valid http:// or https:// URL.');
      return;
    }

    setSubmitting(true);
    try {
      await onAddAttachment({ url: trimmedUrl, title: title.trim() });
      onClose();
    } catch (err) {
      setError(err?.message || 'Could not add attachment.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.popover} role="dialog" aria-label="Attach a link">
      <div className={styles.header}>
        <h3 className={styles.title}>Attach</h3>
        <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close">
          <X size={15} />
        </button>
      </div>

      <form onSubmit={handleSubmit} noValidate>
        <label htmlFor="attach-url-input" className={styles.label}>
          Paste a link
        </label>
        <input
          id="attach-url-input"
          type="url"
          className={styles.fieldInput}
          placeholder="https://example.com/spec"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setError('');
          }}
          autoFocus
        />

        <label htmlFor="attach-title-input" className={styles.label}>
          Display text (optional)
        </label>
        <input
          id="attach-title-input"
          type="text"
          className={styles.fieldInput}
          placeholder="Text to display"
          maxLength={200}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />

        {error && (
          <div className={styles.error} role="alert">
            {error}
          </div>
        )}

        <button type="submit" className={styles.primaryBtn} disabled={submitting}>
          {submitting ? 'Attaching...' : 'Attach'}
        </button>
      </form>
    </div>
  );
}

export function CoverPopover({ card, onClose, onSelectCover }) {
  return (
    <div className={styles.popover} role="dialog" aria-label="Cover">
      <div className={styles.header}>
        <h3 className={styles.title}>Cover</h3>
        <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close">
          <X size={15} />
        </button>
      </div>

      <span className={styles.label}>Colors</span>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 6,
          marginBottom: 12,
        }}
      >
        {LABEL_COLORS.map((color) => {
          const meta = LABEL_COLOR_MAP[color];
          const selected = card.coverColor === color;
          return (
            <button
              key={color}
              type="button"
              aria-label={`Set ${meta.defaultName} cover`}
              style={{
                height: 32,
                border: selected ? '2px solid var(--tb-action-blue)' : 'none',
                borderRadius: 4,
                backgroundColor: meta.bg,
                color: meta.text,
                cursor: 'pointer',
                display: 'grid',
                placeItems: 'center',
              }}
              onClick={() => {
                onSelectCover(color);
                onClose();
              }}
            >
              {selected && <Check size={14} strokeWidth={3} />}
            </button>
          );
        })}
      </div>

      {card.coverColor && (
        <button
          type="button"
          className={styles.secondaryBtn}
          style={{ width: '100%' }}
          onClick={() => {
            onSelectCover(null);
            onClose();
          }}
        >
          Remove cover
        </button>
      )}
    </div>
  );
}
