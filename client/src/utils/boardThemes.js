export const BOARD_BACKGROUNDS = [
  {
    id: 'ocean-gradient',
    label: 'Twilight Skyline Ocean',
    value: 'linear-gradient(135deg, #0079BF 0%, #0C3953 100%)',
    hasSkyline: true,
  },
  {
    id: 'trello-magenta-gradient',
    label: 'Trello Purple Magenta Gradient',
    value: 'linear-gradient(135deg, #4B3167 0%, #8F3F7B 55%, #B26191 100%)',
  },
  {
    id: 'twilight-skyline',
    label: 'Midnight Harbor Skyline',
    value: 'linear-gradient(180deg, #073B7A 0%, #0A5FA8 54%, #0B192E 100%)',
    hasSkyline: true,
  },
  {
    id: 'lavender-bloom',
    label: 'Lavender Rose Gradient',
    value: 'linear-gradient(135deg, #8A6AE8 0%, #E074C6 100%)',
  },
  {
    id: 'azure-gradient',
    label: 'Electric Azure Gradient',
    value: 'linear-gradient(135deg, #0065FF 0%, #0079BF 100%)',
  },
  {
    id: 'emerald-gradient',
    label: 'Emerald Teal Gradient',
    value: 'linear-gradient(135deg, #1F845A 0%, #0C3953 100%)',
  },
  {
    id: 'plum-gradient',
    label: 'Deep Plum Gradient',
    value: 'linear-gradient(135deg, #89609E 0%, #4B2A63 100%)',
  },
  {
    id: 'white-template',
    label: 'White Template',
    value: '#FFFFFF',
    isLightSurface: true,
  },
  {
    id: 'sandal-template',
    label: 'Sandal Template',
    value: 'linear-gradient(135deg, #FAF3E8 0%, #EBD7BC 100%)',
    isLightSurface: true,
  },
  {
    id: 'berry-gradient',
    label: 'Berry Rose Gradient',
    value: 'linear-gradient(135deg, #CD5A91 0%, #7F265B 100%)',
  },
  {
    id: 'soft-white-gradient',
    label: 'Soft White Gradient',
    value: 'linear-gradient(135deg, #FFFFFF 0%, #F1F5F9 100%)',
    isLightSurface: true,
  },
  {
    id: 'classic-sandal',
    label: 'Warm Sandal',
    value: '#EFE0C9',
    isLightSurface: true,
  },
  {
    id: 'midnight-slate',
    label: 'Midnight Slate',
    value: '#1D2125',
  },
  {
    id: 'trello-blue',
    label: 'Trello Blue',
    value: '#0079BF',
  },
  {
    id: 'forest-green',
    label: 'Forest Green',
    value: '#519839',
  },
];

function getHexLuminance(hex) {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return 0;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

export function isLightBoardBackground(background = '') {
  const normalized = String(background).trim();
  if (!normalized) return false;
  if (BOARD_BACKGROUNDS.some((bg) => bg.isLightSurface && bg.value === normalized)) {
    return true;
  }
  const hexMatches = normalized.match(/#[0-9A-Fa-f]{6}/g);
  if (!hexMatches || hexMatches.length === 0) return false;
  const avgLum =
    hexMatches.reduce((sum, hex) => sum + getHexLuminance(hex), 0) / hexMatches.length;
  return avgLum >= 185;
}

export function isSkylineTheme(background = '') {
  const normalized = String(background).trim();
  return (
    normalized === BOARD_BACKGROUNDS[0].value ||
    normalized === BOARD_BACKGROUNDS[2].value
  );
}

export const LIST_COLOR_OPTIONS = [
  { id: 'default', label: 'Default', swatch: '#22272B', cssVar: 'var(--tb-bg-list)' },
  { id: 'purple', label: 'Purple', swatch: '#8F7EE7', cssVar: 'var(--tb-list-purple)' },
  { id: 'yellow', label: 'Gold', swatch: '#E2B203', cssVar: 'var(--tb-list-yellow)' },
  { id: 'green', label: 'Green', swatch: '#4BCE97', cssVar: 'var(--tb-list-green)' },
  { id: 'blue', label: 'Blue', swatch: '#579DFF', cssVar: 'var(--tb-list-blue)' },
  { id: 'orange', label: 'Orange', swatch: '#FAA53D', cssVar: 'var(--tb-list-orange)' },
  { id: 'red', label: 'Red', swatch: '#F87168', cssVar: 'var(--tb-list-red)' },
  { id: 'teal', label: 'Teal', swatch: '#6CC3E0', cssVar: 'var(--tb-list-teal)' },
  { id: 'gray', label: 'Charcoal', swatch: '#8C9BAB', cssVar: 'var(--tb-list-gray)' },
];

export const LIST_COLOR_VAR_MAP = Object.fromEntries(
  LIST_COLOR_OPTIONS.map((opt) => [opt.id, opt.cssVar])
);

export const BOARD_TEMPLATES = [
  {
    id: 'personal-planner',
    title: 'My Trello Board',
    category: 'Personal & Study',
    description: '4-stage board with purple guide, gold Today, green This Week, and Later lists.',
    background: BOARD_BACKGROUNDS[1].value,
    lists: ['Inbox / Guide', 'Today', 'This Week', 'Later'],
  },
  {
    id: 'crm-workflow',
    title: 'General Business CRM',
    category: 'Software & CRM',
    description: 'Track leads, requirements, development, testing, and closed deals across 6 stages.',
    background: BOARD_BACKGROUNDS[0].value,
    lists: ['To Do', 'Doing', 'Code Review', 'Testing', 'Done'],
  },
  {
    id: 'white-template',
    title: 'White Template',
    category: 'Minimal & Light',
    description: 'Full pure-white board workspace with To Do, In Progress, and Done lists.',
    background: '#FFFFFF',
    lists: ['To Do', 'In Progress', 'Done'],
  },
  {
    id: 'sandal-template',
    title: 'Sandal Template',
    category: 'Minimal & Light',
    description: 'Warm sandal-toned board workspace with To Do, In Progress, and Done lists.',
    background: 'linear-gradient(135deg, #FAF3E8 0%, #EBD7BC 100%)',
    lists: ['To Do', 'In Progress', 'Done'],
  },
  {
    id: 'sprint-kanban',
    title: 'Agile Sprint Kanban',
    category: 'Project Management',
    description: 'Plan weekly sprints with clear backlog prioritization, WIP progress, and QA review.',
    background: BOARD_BACKGROUNDS[4].value,
    lists: ['Backlog', 'Sprint Ready', 'In Progress', 'In Review', 'Shipped'],
  },
  {
    id: 'study-tracker',
    title: 'Subjects & Study Planner',
    category: 'Personal & Study',
    description: 'Organize coursework modules, practice topics, mock exams, and completed milestones.',
    background: BOARD_BACKGROUNDS[6].value,
    lists: ['Subjects to study', 'This Week', 'Practicing', 'Mastered'],
  },
  {
    id: 'design-system',
    title: 'Product & Design Pipeline',
    category: 'Design & Product',
    description: 'Coordinate discovery research, wireframes, design review, and engineering handoff.',
    background: BOARD_BACKGROUNDS[9].value,
    lists: ['Discovery', 'Wireframes', 'Design Critique', 'Ready for Dev', 'Live'],
  },
  {
    id: 'bug-triage',
    title: 'Bug Triage & QA Pipeline',
    category: 'Software & CRM',
    description: 'Capture incoming defect reports, verify reproduction steps, and ship fixes fast.',
    background: BOARD_BACKGROUNDS[5].value,
    lists: ['Reported', 'Reproducing', 'In Fix', 'QA Verified'],
  },
];

export const CARD_TEMPLATES = [
  {
    id: 'feature',
    name: 'Feature Specification',
    title: 'Feature: [Short Feature Name]',
    description:
      '## Summary\nDescribe the user goal.\n\n## Acceptance Criteria\n- [ ] Functional test verified',
    labels: [{ color: 'green', name: 'Feature' }],
    coverColor: 'green',
    checklist: {
      title: 'Implementation Checklist',
      items: [
        { text: 'Design API & validation', completed: false },
        { text: 'Implement UI component', completed: false },
        { text: 'Run QA checks', completed: false },
      ],
    },
  },
  {
    id: 'bug',
    name: 'Bug Report',
    title: 'Bug: [Describe Issue]',
    description: '## Steps to Reproduce\n1. \n2. \n\n## Expected vs Actual\n',
    labels: [{ color: 'red', name: 'Bug' }],
    coverColor: 'red',
    checklist: {
      title: 'Bug Triage',
      items: [
        { text: 'Reproduce locally', completed: false },
        { text: 'Add regression test', completed: false },
      ],
    },
  },
  {
    id: 'review',
    name: 'Code / QA Review Task',
    title: 'Review: [Module / PR Title]',
    description: 'Verify authorization, edge cases, and responsive layout.',
    labels: [{ color: 'purple', name: 'Review' }],
    coverColor: 'purple',
    checklist: {
      title: 'Review Checklist',
      items: [
        { text: 'Check security & RBAC', completed: false },
        { text: 'Verify desktop & mobile UI', completed: false },
      ],
    },
  },
];

export function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatRelativeTime(dateInput) {
  if (!dateInput) return '';
  const date = new Date(dateInput);
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString();
}
