export const LABEL_COLOR_MAP = {
  green: { bg: '#61BD4F', text: '#FFFFFF', defaultName: 'Green', symbol: '✓' },
  yellow: { bg: '#F2D600', text: '#172B4D', defaultName: 'Yellow', symbol: '▲' },
  orange: { bg: '#FF9F1A', text: '#172B4D', defaultName: 'Orange', symbol: '◆' },
  red: { bg: '#EB5A46', text: '#FFFFFF', defaultName: 'Red', symbol: '●' },
  purple: { bg: '#C377E0', text: '#FFFFFF', defaultName: 'Purple', symbol: '★' },
  blue: { bg: '#0079BF', text: '#FFFFFF', defaultName: 'Blue', symbol: '■' },
};

export const LABEL_COLORS = Object.keys(LABEL_COLOR_MAP);

export function getDueStatus(dueDate, isCompleted = false) {
  if (!dueDate) return null;
  if (isCompleted) return 'completed';

  const dueMs = new Date(dueDate).getTime();
  if (Number.isNaN(dueMs)) return null;

  const nowMs = Date.now();
  if (dueMs < nowMs) return 'overdue';
  if (dueMs - nowMs <= 24 * 60 * 60 * 1000) return 'due_soon';
  return 'upcoming';
}

export function formatShortDueDate(dueDate) {
  if (!dueDate) return '';
  const date = new Date(dueDate);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export function getChecklistProgress(checklist) {
  if (!checklist || !Array.isArray(checklist.items)) {
    return { total: 0, completed: 0, percent: 0 };
  }
  const total = checklist.items.length;
  const completed = checklist.items.filter((item) => item.completed).length;
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
  return { total, completed, percent };
}
