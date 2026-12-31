import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  CalendarClock,
  Check,
  Clock,
  Columns3,
  Copy,
  CreditCard,
  Download,
  FileBarChart2,
  Play,
  Plug,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import automationApi from '../api/automationApi';
import { getApiErrorMessage } from '../api/axios';
import { useToast } from '../context/ToastContext';
import useFocusTrap from '../hooks/useFocusTrap';
import { formatRelativeTime } from '../utils/boardThemes';
import { LABEL_COLORS, LABEL_COLOR_MAP } from '../utils/cardHelpers';
import styles from './AutomationModal.module.css';

const NAV_GROUPS = [
  {
    heading: 'Automations',
    items: [
      { id: 'rules', label: 'Rules', category: 'rule', icon: Zap },
      { id: 'scheduled', label: 'Scheduled', category: 'scheduled', icon: Clock },
      { id: 'due_date', label: 'Due date', category: 'due_date', icon: CalendarClock },
    ],
  },
  {
    heading: 'Custom buttons',
    items: [
      { id: 'card_buttons', label: 'Card buttons', category: 'card_button', icon: CreditCard },
      { id: 'board_buttons', label: 'Board buttons', category: 'board_button', icon: Columns3 },
    ],
  },
  {
    heading: 'App automations',
    items: [{ id: 'apps', label: 'View apps', icon: Plug }],
  },
  {
    heading: 'More',
    items: [
      { id: 'suggestions', label: 'Suggestions', icon: Sparkles },
      { id: 'reports', label: 'Reports', icon: FileBarChart2 },
      { id: 'activity', label: 'Activity', icon: Activity },
    ],
  },
];

const SECTION_META = {
  rules: {
    title: 'Rules',
    subtitle: 'Rules are simple: when one thing happens, another thing happens automatically.',
    cta: 'Create automation',
    category: 'rule',
  },
  scheduled: {
    title: 'Scheduled',
    subtitle: 'Make your schedule work for you with actions based on a schedule.',
    cta: 'Create automation',
    category: 'scheduled',
  },
  due_date: {
    title: 'Due date',
    subtitle: "Make things happen automatically based on a card's due date.",
    cta: 'Create automation',
    category: 'due_date',
  },
  card_buttons: {
    title: 'Card buttons',
    subtitle: 'Add quick actions to your cards with a button.',
    cta: 'Create button',
    category: 'card_button',
  },
  board_buttons: {
    title: 'Board buttons',
    subtitle: 'Make multiple board actions happen with a single button.',
    cta: 'Create button',
    category: 'board_button',
  },
  apps: {
    title: 'App automations',
    subtitle: 'Built-in CRM workflow connectors, notifications, and card template triggers.',
  },
  suggestions: {
    title: 'Automation suggestions',
    subtitle: 'Suggested automations are generated from your recent activity on this board.',
  },
  reports: {
    title: 'Reports',
    subtitle: 'Create email-ready board summaries and overdue snapshots on demand.',
  },
  activity: {
    title: 'Activity',
    subtitle: 'Inspect every automation run, custom button click, and log detail.',
  },
};

const REPORT_TEMPLATES = [
  {
    type: 'snapshot',
    title: 'Board snapshot',
    description: 'A live summary of active lists, card counts, and completed work.',
  },
  {
    type: 'due_soon',
    title: 'Due soon',
    description: 'All open cards that are due within the next 7 days.',
  },
  {
    type: 'overdue',
    title: 'Overdue cards',
    description: 'List of incomplete cards past their scheduled due date.',
  },
  {
    type: 'my_cards',
    title: 'My cards',
    description: 'All active cards you are currently assigned to.',
  },
];

function getRuleCategory(rule) {
  return rule.category || 'rule';
}

function describeAction(action, board) {
  const p = action.payload || {};
  switch (action.type) {
    case 'add_label':
      return `Add label (${p.name || p.color || 'blue'})`;
    case 'assign_member': {
      if (p.userId === '__actor__') return 'Assign actor / join card';
      const m = (board.members || []).find((entry) => entry.user?._id === p.userId);
      return `Assign ${m?.user?.name || 'member'}`;
    }
    case 'remove_all_members':
      return 'Remove all members';
    case 'set_due_date_days':
      return `Set due date (+${p.days ?? 1}d)`;
    case 'mark_due_complete':
      return 'Mark due date complete';
    case 'remove_due_date':
      return 'Remove due date';
    case 'add_checklist':
      return `Add checklist "${p.title || 'Checklist'}"`;
    case 'post_comment':
      return `Post comment "${(p.text || '').slice(0, 32)}${(p.text || '').length > 32 ? '…' : ''}"`;
    case 'move_card':
      return `Move to "${p.targetListName || ''}"${p.position === 'top' ? ' (top)' : ''}`;
    case 'notify_members':
      return 'Notify members';
    case 'sort_list':
      return `Sort "${p.listName || 'list'}" (${p.sortBy || 'due_asc'})`;
    case 'archive_list_cards':
      return `Archive cards in "${p.listName || ''}"`;
    case 'move_list_cards':
      return `Move ${p.limit ? `${p.limit} ` : ''}cards "${p.sourceListName || ''}" → "${
        p.targetListName || ''
      }"`;
    case 'create_card_in_list':
      return `Create "${p.title || 'Task'}" in "${p.listName || ''}"`;
    default:
      return action.type;
  }
}

function describeTrigger(rule) {
  const event = rule.trigger?.event;
  const listName = rule.trigger?.listName || '';
  const sched = rule.trigger?.schedule || {};

  switch (event) {
    case 'card_created_in_list':
      return `When a card is created in list "${listName}"`;
    case 'card_moved_to_list':
      return `When a card is moved into list "${listName}"`;
    case 'card_added_to_member':
      return 'When a member is added to a card';
    case 'scheduled_daily':
      return `Every day at ${sched.timeOfDay || '08:55'}`;
    case 'scheduled_weekly':
      return `Every ${sched.dayOfWeek || 'Monday'} at ${sched.timeOfDay || '09:00'}`;
    case 'due_date_moment':
      return 'The moment a card is due';
    case 'due_date_before':
      return `${sched.offsetValue ?? 2} ${sched.offsetUnit || 'hours'} before a card is due`;
    case 'due_date_after':
      return `${sched.offsetValue ?? 3} ${sched.offsetUnit || 'days'} after a card is due`;
    case 'card_button_click':
      return `Card button "${rule.name}" (available on card details)`;
    case 'board_button_click':
      return `Board button "${rule.name}" (available on board header)`;
    default:
      return event;
  }
}

function findMatchingListTitle(lists, candidates, fallbackIndex = 0) {
  for (const name of candidates) {
    const hit = lists.find((l) => l.title.trim().toLowerCase() === name.toLowerCase());
    if (hit) return hit.title;
  }
  return lists[fallbackIndex]?.title || lists[0]?.title || candidates[0];
}

export default function AutomationModal({
  isOpen,
  board,
  lists = [],
  cards = [],
  initialPreset = null,
  onClose,
  onRulesChanged,
  onBoardMutated,
}) {
  const toast = useToast();
  const dialogRef = useRef(null);

  const [section, setSection] = useState('rules');
  const [rules, setRules] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showBuilder, setShowBuilder] = useState(false);

  const todoListTitle = useMemo(
    () => findMatchingListTitle(lists, ['To Do', 'Product Backlog', 'Backlog'], 0),
    [lists]
  );
  const doingListTitle = useMemo(
    () => findMatchingListTitle(lists, ['Doing', 'In Progress', 'Code Review'], 1),
    [lists]
  );
  const doneListTitle = useMemo(
    () => findMatchingListTitle(lists, ['Done', 'Completed', 'Shipped'], lists.length - 1),
    [lists]
  );

  // Builder state
  const [ruleName, setRuleName] = useState('New To Do Card Automation');
  const [triggerEvent, setTriggerEvent] = useState('card_created_in_list');
  const [triggerListName, setTriggerListName] = useState(todoListTitle);
  const [schedTime, setSchedTime] = useState('08:55');
  const [schedDay, setSchedDay] = useState('Monday');
  const [dueOffsetValue, setDueOffsetValue] = useState(2);
  const [dueOffsetUnit, setDueOffsetUnit] = useState('hours');

  // Card action toggles
  const [useLabel, setUseLabel] = useState(true);
  const [labelColor, setLabelColor] = useState('blue');
  const [labelName, setLabelName] = useState('');

  const [useAssign, setUseAssign] = useState(false);
  const [assignUserId, setAssignUserId] = useState('__actor__');

  const [useRemoveMembers, setUseRemoveMembers] = useState(false);
  const [useDueDate, setUseDueDate] = useState(false);
  const [dueDays, setDueDays] = useState(3);
  const [useMarkComplete, setUseMarkComplete] = useState(false);
  const [useRemoveDueDate, setUseRemoveDueDate] = useState(false);

  const [useChecklist, setUseChecklist] = useState(false);
  const [checklistTitle, setChecklistTitle] = useState('Triage Checklist');
  const [checklistItems, setChecklistItems] = useState('Review requirements, Assign owner');

  const [useComment, setUseComment] = useState(false);
  const [commentText, setCommentText] = useState('Automated workflow rule triggered.');

  const [useMove, setUseMove] = useState(false);
  const [moveTargetList, setMoveTargetList] = useState('');
  const [movePosition, setMovePosition] = useState('bottom');

  const [useNotify, setUseNotify] = useState(false);
  const [notifyMessage, setNotifyMessage] = useState('New card needs attention');

  // Board / Scheduled batch action toggles
  const [useSortList, setUseSortList] = useState(false);
  const [sortListName, setSortListName] = useState('');
  const [sortByMode, setSortByMode] = useState('due_asc');

  const [useMoveBatch, setUseMoveBatch] = useState(false);
  const [batchFromList, setBatchFromList] = useState('');
  const [batchToList, setBatchToList] = useState('');
  const [batchLimit, setBatchLimit] = useState(2);

  const [useArchiveListCards, setUseArchiveListCards] = useState(false);
  const [archiveListName, setArchiveListName] = useState('');

  const [useCreateCard, setUseCreateCard] = useState(false);
  const [createCardListName, setCreateCardListName] = useState('');
  const [createCardTitle, setCreateCardTitle] = useState('Planning Meeting');

  const [saving, setSaving] = useState(false);
  const [runningRuleId, setRunningRuleId] = useState(null);
  const [testCardId, setTestCardId] = useState('');
  const [activeReport, setActiveReport] = useState(null);
  const [loadingReportType, setLoadingReportType] = useState('');

  const onRulesChangedRef = useRef(onRulesChanged);
  const wasOpenRef = useRef(false);
  const prevBoardIdRef = useRef(null);
  const prevPresetRef = useRef(null);
  onRulesChangedRef.current = onRulesChanged;

  const handleClose = useCallback(() => {
    onClose();
  }, [onClose]);

  useFocusTrap(dialogRef, isOpen, handleClose);

  const loadAutomations = useCallback(async () => {
    if (!isOpen || !board?._id) return;
    setLoading(true);
    try {
      const data = await automationApi.getBoardAutomations(board._id);
      const nextRules = data.rules || [];
      setRules(nextRules);
      setLogs(data.logs || []);
      onRulesChangedRef.current?.(nextRules);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not load board automations'));
    } finally {
      setLoading(false);
    }
  }, [isOpen, board?._id, toast]);

  const resetBuilderForSection = useCallback(
    (targetSection) => {
      setUseLabel(targetSection === 'rules' || targetSection === 'due_date' || targetSection === 'card_buttons');
      setUseAssign(false);
      setUseRemoveMembers(false);
      setUseDueDate(false);
      setUseMarkComplete(false);
      setUseRemoveDueDate(false);
      setUseChecklist(false);
      setUseComment(false);
      setUseMove(false);
      setUseNotify(false);
      setUseSortList(targetSection === 'scheduled' || targetSection === 'board_buttons');
      setUseMoveBatch(false);
      setUseArchiveListCards(false);
      setUseCreateCard(false);

      if (targetSection === 'scheduled') {
        setTriggerEvent('scheduled_daily');
        setRuleName('Daily List Sort');
      } else if (targetSection === 'due_date') {
        setTriggerEvent('due_date_before');
        setRuleName('Due Soon Red Label Alert');
        setLabelColor('red');
      } else if (targetSection === 'card_buttons') {
        setTriggerEvent('card_button_click');
        setRuleName('Assign & Start');
        setUseAssign(true);
      } else if (targetSection === 'board_buttons') {
        setTriggerEvent('board_button_click');
        setRuleName('Prioritize Doing List');
      } else {
        setTriggerEvent('card_created_in_list');
        setRuleName(`${todoListTitle} Card Automation`);
      }
    },
    [todoListTitle]
  );

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      prevPresetRef.current = null;
      return;
    }

    const openedFresh = !wasOpenRef.current;
    const boardChanged = prevBoardIdRef.current !== board?._id;
    const presetChanged = prevPresetRef.current !== initialPreset;

    if (openedFresh || boardChanged || presetChanged) {
      wasOpenRef.current = true;
      prevBoardIdRef.current = board?._id || null;
      prevPresetRef.current = initialPreset;

      setActiveReport(null);
      if (initialPreset) {
        const targetSec = initialPreset.section || 'rules';
        setSection(targetSec);
        resetBuilderForSection(targetSec);
        setShowBuilder(Boolean(initialPreset.openBuilder ?? true));
        setTriggerEvent(initialPreset.event || 'card_created_in_list');
        setTriggerListName(initialPreset.listName || todoListTitle);
        setRuleName(
          initialPreset.listName
            ? `${initialPreset.listName} Automation`
            : 'New Board Automation'
        );
      } else {
        setSection('rules');
        setShowBuilder(false);
        resetBuilderForSection('rules');
        setTriggerListName(todoListTitle);
      }

      setAssignUserId(board?.members?.[0]?.user?._id || '__actor__');
      setMoveTargetList(doneListTitle);
      setSortListName(doingListTitle);
      setBatchFromList(todoListTitle);
      setBatchToList(doingListTitle);
      setArchiveListName(doneListTitle);
      setCreateCardListName(todoListTitle);
      if (cards.length > 0) {
        setTestCardId((prev) =>
          prev && cards.some((c) => c._id === prev) ? prev : cards[0]._id
        );
      }
      loadAutomations();
    }
  }, [
    isOpen,
    board,
    initialPreset,
    todoListTitle,
    doingListTitle,
    doneListTitle,
    cards,
    resetBuilderForSection,
    loadAutomations,
  ]);

  const categoryCounts = useMemo(() => {
    const counts = {
      rule: 0,
      scheduled: 0,
      due_date: 0,
      card_button: 0,
      board_button: 0,
    };
    for (const r of rules) {
      const cat = getRuleCategory(r);
      counts[cat] = (counts[cat] || 0) + 1;
    }
    return counts;
  }, [rules]);

  const examplesBySection = useMemo(
    () => ({
      rules: [
        {
          id: 'ex-todo-steps',
          text: `When a card is created in list "${todoListTitle}", add checklist "Steps" and assign Priority/Backend label.`,
          payload: {
            name: `New ${todoListTitle} Checklist Automation`,
            category: 'rule',
            enabled: true,
            trigger: { event: 'card_created_in_list', listName: todoListTitle },
            actions: [
              { type: 'add_label', payload: { color: 'blue', name: 'Backend' } },
              {
                type: 'add_checklist',
                payload: {
                  title: 'Steps',
                  items: ['Review requirements', 'Implement task', 'Verify QA'],
                },
              },
            ],
          },
        },
        {
          id: 'ex-done-cleanup',
          text: `When a card is moved to list "${doneListTitle}", mark the due date as complete and remove all members.`,
          payload: {
            name: `Complete Card in ${doneListTitle}`,
            category: 'rule',
            enabled: true,
            trigger: { event: 'card_moved_to_list', listName: doneListTitle },
            actions: [
              { type: 'mark_due_complete', payload: {} },
              { type: 'remove_all_members', payload: {} },
            ],
          },
        },
        {
          id: 'ex-added-member',
          text: `When a member is added to a card, set due date in 5 days and post comment "I got this!".`,
          payload: {
            name: 'Auto-Schedule Assigned Card',
            category: 'rule',
            enabled: true,
            trigger: { event: 'card_added_to_member', listName: '' },
            actions: [
              { type: 'set_due_date_days', payload: { days: 5, reminder: '1 Day before' } },
              { type: 'post_comment', payload: { text: 'I got this!' } },
            ],
          },
        },
      ],
      scheduled: [
        {
          id: 'ex-sched-sort',
          text: `Every day at 8:55am, sort the list "${todoListTitle}" by due date.`,
          payload: {
            name: `Daily Sort ${todoListTitle}`,
            category: 'scheduled',
            enabled: true,
            trigger: {
              event: 'scheduled_daily',
              listName: todoListTitle,
              schedule: { timeOfDay: '08:55' },
            },
            actions: [
              {
                type: 'sort_list',
                payload: { listName: todoListTitle, sortBy: 'due_asc' },
              },
            ],
          },
        },
        {
          id: 'ex-sched-meeting',
          text: `Every Monday at 9:00am, create a card called "Planning Meeting" in "${todoListTitle}".`,
          payload: {
            name: 'Weekly Planning Meeting Card',
            category: 'scheduled',
            enabled: true,
            trigger: {
              event: 'scheduled_weekly',
              listName: todoListTitle,
              schedule: { dayOfWeek: 'Monday', timeOfDay: '09:00' },
            },
            actions: [
              {
                type: 'create_card_in_list',
                payload: {
                  listName: todoListTitle,
                  title: 'Planning Meeting',
                  assignCreator: true,
                },
              },
            ],
          },
        },
      ],
      due_date: [
        {
          id: 'ex-due-moment',
          text: `The moment a card is due, move it to the top of "${todoListTitle}" and assign actor.`,
          payload: {
            name: 'Escalate Due Cards to Top',
            category: 'due_date',
            enabled: true,
            trigger: { event: 'due_date_moment', listName: todoListTitle },
            actions: [
              { type: 'move_card', payload: { targetListName: todoListTitle, position: 'top' } },
              { type: 'assign_member', payload: { userId: '__actor__' } },
            ],
          },
        },
        {
          id: 'ex-due-before',
          text: '2 hours before a card is due, add the red Priority label to the card.',
          payload: {
            name: 'Due Soon Red Label',
            category: 'due_date',
            enabled: true,
            trigger: {
              event: 'due_date_before',
              listName: '',
              schedule: { offsetValue: 2, offsetUnit: 'hours' },
            },
            actions: [{ type: 'add_label', payload: { color: 'red', name: 'Due Soon' } }],
          },
        },
        {
          id: 'ex-due-after',
          text: '3 days after a card is due, post comment "@board This card was due 3 days ago".',
          payload: {
            name: 'Overdue Reminder Comment',
            category: 'due_date',
            enabled: true,
            trigger: {
              event: 'due_date_after',
              listName: '',
              schedule: { offsetValue: 3, offsetUnit: 'days' },
            },
            actions: [
              {
                type: 'post_comment',
                payload: { text: '@board This card was due 3 days ago' },
              },
            ],
          },
        },
      ],
      card_buttons: [
        {
          id: 'ex-cb-assign',
          text: `Assign to me: join the card, add the "In progress" label, and add a "To do" checklist.`,
          payload: {
            name: 'Assign to me',
            category: 'card_button',
            enabled: true,
            trigger: { event: 'card_button_click', listName: '' },
            actions: [
              { type: 'assign_member', payload: { userId: '__actor__' } },
              { type: 'add_label', payload: { color: 'yellow', name: 'In progress' } },
              {
                type: 'add_checklist',
                payload: { title: 'To do', items: ['Start work', 'Review output'] },
              },
            ],
          },
        },
        {
          id: 'ex-cb-done',
          text: `Completed: Move the card to "${doneListTitle}", mark complete, and remove due date.`,
          payload: {
            name: 'Completed',
            category: 'card_button',
            enabled: true,
            trigger: { event: 'card_button_click', listName: '' },
            actions: [
              { type: 'move_card', payload: { targetListName: doneListTitle } },
              { type: 'mark_due_complete', payload: {} },
              { type: 'remove_due_date', payload: {} },
            ],
          },
        },
        {
          id: 'ex-cb-review',
          text: `Send to review: Assign a member, add "For review" label, and comment "Ready for review!"`,
          payload: {
            name: 'Send to review',
            category: 'card_button',
            enabled: true,
            trigger: { event: 'card_button_click', listName: '' },
            actions: [
              {
                type: 'assign_member',
                payload: {
                  userId:
                    board?.members?.[0]?.user?._id ||
                    board?.members?.[0]?.user ||
                    '__actor__',
                },
              },
              { type: 'add_label', payload: { color: 'purple', name: 'For review' } },
              { type: 'post_comment', payload: { text: 'Ready for review!' } },
            ],
          },
        },
      ],
      board_buttons: [
        {
          id: 'ex-bb-cleanup',
          text: `Monday setup: Archive all cards in "${doneListTitle}" and sort "${todoListTitle}" by due date.`,
          payload: {
            name: 'Monday setup',
            category: 'board_button',
            enabled: true,
            trigger: { event: 'board_button_click', listName: '' },
            actions: [
              { type: 'archive_list_cards', payload: { listName: doneListTitle } },
              { type: 'sort_list', payload: { listName: todoListTitle, sortBy: 'due_asc' } },
            ],
          },
        },
        {
          id: 'ex-bb-prioritize',
          text: `Prioritize: Sort cards in list "${doingListTitle}" by due date.`,
          payload: {
            name: 'Prioritize',
            category: 'board_button',
            enabled: true,
            trigger: { event: 'board_button_click', listName: '' },
            actions: [
              { type: 'sort_list', payload: { listName: doingListTitle, sortBy: 'due_asc' } },
            ],
          },
        },
        {
          id: 'ex-bb-pull',
          text: `Sprint pull: Move up to 2 cards from "${todoListTitle}" to "${doingListTitle}".`,
          payload: {
            name: 'Pull 2 cards to Doing',
            category: 'board_button',
            enabled: true,
            trigger: { event: 'board_button_click', listName: '' },
            actions: [
              {
                type: 'move_list_cards',
                payload: {
                  sourceListName: todoListTitle,
                  targetListName: doingListTitle,
                  limit: 2,
                },
              },
            ],
          },
        },
      ],
    }),
    [todoListTitle, doingListTitle, doneListTitle, board?.members]
  );

  const dynamicSuggestions = useMemo(() => {
    const existingNames = new Set(rules.map((r) => r.name.trim().toLowerCase()));
    const listPool = [];

    if (!existingNames.has('new to do card automation')) {
      listPool.push({
        id: 'sug-crm-triage',
        title: `Auto-triage new cards in "${todoListTitle}"`,
        description: `Automatically attach label, due date (+3d), and a triage checklist whenever a card enters "${todoListTitle}".`,
        payload: {
          name: 'New To Do Card Automation',
          category: 'rule',
          enabled: true,
          trigger: { event: 'card_created_in_list', listName: todoListTitle },
          actions: [
            { type: 'add_label', payload: { color: 'blue', name: 'Backend' } },
            { type: 'set_due_date_days', payload: { days: 3, reminder: '1 Day before' } },
            {
              type: 'add_checklist',
              payload: {
                title: 'Triage Checklist',
                items: ['Review requirements', 'Assign owner', 'Estimate effort'],
              },
            },
          ],
        },
      });
    }

    if (!existingNames.has(`complete card in ${doneListTitle}`.toLowerCase())) {
      listPool.push({
        id: 'sug-done-complete',
        title: `Auto-complete cards moved to "${doneListTitle}"`,
        description: `When a card reaches "${doneListTitle}", mark due date complete and notify watchers.`,
        payload: {
          name: `Complete Card in ${doneListTitle}`,
          category: 'rule',
          enabled: true,
          trigger: { event: 'card_moved_to_list', listName: doneListTitle },
          actions: [
            { type: 'mark_due_complete', payload: {} },
            {
              type: 'post_comment',
              payload: { text: `Moved to ${doneListTitle} and marked complete.` },
            },
          ],
        },
      });
    }

    const overdueCount = cards.filter(
      (c) => c.dueDate && !c.isCompleted && new Date(c.dueDate).getTime() < Date.now()
    ).length;
    if (overdueCount > 0 && !existingNames.has('due soon red label')) {
      listPool.push({
        id: 'sug-due-alert',
        title: 'Flag upcoming due dates with a Red label',
        description: `${overdueCount} open overdue card(s) detected on this board. Add a due-date label rule to surface deadlines early.`,
        payload: examplesBySection.due_date[1].payload,
      });
    }

    if (!existingNames.has('completed')) {
      listPool.push({
        id: 'sug-card-btn',
        title: 'Add 1-click "Completed" Card Button',
        description: `Adds a button on every card dialog to jump to "${doneListTitle}" and complete in one click.`,
        payload: examplesBySection.card_buttons[1].payload,
      });
    }

    return listPool;
  }, [rules, cards, todoListTitle, doneListTitle, examplesBySection]);

  if (!isOpen || !board) return null;

  const meta = SECTION_META[section] || SECTION_META.rules;
  const activeCategory = meta.category || null;
  const visibleRules = activeCategory
    ? rules.filter((r) => getRuleCategory(r) === activeCategory)
    : [];
  const examples = examplesBySection[section] || [];

  async function handleAddPresetRule(payload) {
    setSaving(true);
    try {
      const created = await automationApi.createRule(board._id, payload);
      const nextRules = [created, ...rules];
      setRules(nextRules);
      onRulesChanged?.(nextRules);
      toast.success(`Added "${created.name}"`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not add automation'));
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleEnabled(rule) {
    try {
      const updated = await automationApi.updateRule(rule._id, {
        enabled: !rule.enabled,
      });
      const nextRules = rules.map((r) => (r._id === rule._id ? updated : r));
      setRules(nextRules);
      onRulesChanged?.(nextRules);
      toast.info(`${updated.name} ${updated.enabled ? 'enabled' : 'disabled'}`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not update rule'));
    }
  }

  async function handleDeleteRule(rule) {
    try {
      await automationApi.deleteRule(rule._id);
      const nextRules = rules.filter((r) => r._id !== rule._id);
      setRules(nextRules);
      onRulesChanged?.(nextRules);
      toast.info(`Deleted "${rule.name}"`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not delete rule'));
    }
  }

  async function handleRunRule(rule) {
    setRunningRuleId(rule._id);
    try {
      const cat = getRuleCategory(rule);
      const isBoardLevelAction = (rule.actions || []).some((a) =>
        ['sort_list', 'archive_list_cards', 'move_list_cards', 'create_card_in_list'].includes(
          a.type
        )
      );
      const payload =
        cat === 'due_date' || cat === 'board_button' || isBoardLevelAction
          ? {}
          : testCardId
            ? { cardId: testCardId }
            : {};

      const res = await automationApi.runRuleNow(rule._id, payload);
      const nextRules = rules.map((r) => (r._id === rule._id && res.rule ? res.rule : r));
      setRules(nextRules);
      if (res.logs?.length > 0) {
        setLogs((prev) => [...res.logs, ...prev].slice(0, 100));
      }
      onRulesChanged?.(nextRules);

      const firstLog = res.logs?.[0];
      if (firstLog?.status === 'success') {
        toast.success(`Ran "${rule.name}": ${firstLog.details}`);
        onBoardMutated?.();
      } else {
        toast.info(firstLog?.details || `Skipped "${rule.name}" — no matching cards`);
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not run automation'));
    } finally {
      setRunningRuleId(null);
    }
  }

  async function handleCreateRule(e) {
    e.preventDefault();
    const actions = [];

    if (useLabel) {
      actions.push({
        type: 'add_label',
        payload: { color: labelColor, name: labelName.trim() },
      });
    }
    if (useAssign && assignUserId) {
      actions.push({
        type: 'assign_member',
        payload: { userId: assignUserId },
      });
    }
    if (useRemoveMembers) {
      actions.push({ type: 'remove_all_members', payload: {} });
    }
    if (useDueDate) {
      actions.push({
        type: 'set_due_date_days',
        payload: { days: Math.max(0, Number(dueDays) || 0), reminder: '1 Day before' },
      });
    }
    if (useMarkComplete) {
      actions.push({ type: 'mark_due_complete', payload: {} });
    }
    if (useRemoveDueDate) {
      actions.push({ type: 'remove_due_date', payload: {} });
    }
    if (useChecklist) {
      actions.push({
        type: 'add_checklist',
        payload: {
          title: checklistTitle.trim() || 'Checklist',
          items: checklistItems
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        },
      });
    }
    if (useComment && commentText.trim()) {
      actions.push({
        type: 'post_comment',
        payload: { text: commentText.trim() },
      });
    }
    if (useMove && moveTargetList.trim()) {
      actions.push({
        type: 'move_card',
        payload: { targetListName: moveTargetList.trim(), position: movePosition },
      });
    }
    if (useNotify) {
      actions.push({
        type: 'notify_members',
        payload: {
          message: notifyMessage.trim() || 'Automation notification',
          userIds: (board.members || []).map((m) => m.user?._id).filter(Boolean),
        },
      });
    }
    if (useSortList && sortListName.trim()) {
      actions.push({
        type: 'sort_list',
        payload: { listName: sortListName.trim(), sortBy: sortByMode },
      });
    }
    if (useMoveBatch && batchFromList.trim() && batchToList.trim()) {
      actions.push({
        type: 'move_list_cards',
        payload: {
          sourceListName: batchFromList.trim(),
          targetListName: batchToList.trim(),
          limit: Math.max(1, Number(batchLimit) || 2),
        },
      });
    }
    if (useArchiveListCards && archiveListName.trim()) {
      actions.push({
        type: 'archive_list_cards',
        payload: { listName: archiveListName.trim() },
      });
    }
    if (useCreateCard && createCardListName.trim()) {
      actions.push({
        type: 'create_card_in_list',
        payload: {
          listName: createCardListName.trim(),
          title: createCardTitle.trim() || 'Scheduled Task',
          assignCreator: true,
        },
      });
    }

    if (actions.length === 0) {
      toast.error('Select at least one automation action.');
      return;
    }

    const category = activeCategory || 'rule';
    const triggerPayload = {
      event: triggerEvent,
      listName: ['card_created_in_list', 'card_moved_to_list'].includes(triggerEvent)
        ? triggerListName.trim() || todoListTitle
        : triggerListName.trim(),
      schedule:
        category === 'scheduled'
          ? { timeOfDay: schedTime, dayOfWeek: schedDay }
          : category === 'due_date'
            ? { offsetValue: Number(dueOffsetValue) || 2, offsetUnit: dueOffsetUnit }
            : {},
    };

    setSaving(true);
    try {
      const created = await automationApi.createRule(board._id, {
        name: ruleName.trim() || 'Board Automation Rule',
        category,
        enabled: true,
        trigger: triggerPayload,
        actions,
      });
      const nextRules = [created, ...rules];
      setRules(nextRules);
      onRulesChanged?.(nextRules);
      setShowBuilder(false);
      toast.success(`Automation "${created.name}" created`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not create automation rule'));
    } finally {
      setSaving(false);
    }
  }

  async function handleRunReport(type) {
    setLoadingReportType(type);
    try {
      const report = await automationApi.generateReport(board._id, type);
      setActiveReport(report);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not generate report'));
    } finally {
      setLoadingReportType('');
    }
  }

  function formatReportMarkdown(report) {
    if (!report) return '';
    const lines = [
      `# ${report.title} — ${report.boardTitle}`,
      `Generated: ${new Date(report.generatedAt).toLocaleString()}`,
      `Lists: ${report.summary.totalLists} | Total cards: ${report.summary.totalCards} | Completed: ${report.summary.completedCards}`,
      '',
    ];
    if (report.type === 'snapshot') {
      for (const row of report.items) {
        lines.push(`- **${row.title}**: ${row.totalCards} card(s) (${row.completedCards} completed)`);
      }
    } else {
      for (const row of report.items) {
        const dueText = row.dueDate ? ` — due ${new Date(row.dueDate).toLocaleDateString()}` : '';
        lines.push(`- [${row.listTitle}] ${row.title}${dueText}`);
      }
      if (report.items.length === 0) lines.push('_No matching cards._');
    }
    return lines.join('\n');
  }

  async function handleCopyReport() {
    if (!activeReport) return;
    try {
      await navigator.clipboard.writeText(formatReportMarkdown(activeReport));
      toast.success('Report summary copied');
    } catch {
      toast.error('Could not copy to clipboard');
    }
  }

  function handleDownloadReport() {
    if (!activeReport) return;
    const blob = new Blob([formatReportMarkdown(activeReport)], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `report-${activeReport.type}-${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function handleSwitchSection(nextId) {
    setSection(nextId);
    setShowBuilder(false);
    resetBuilderForSection(nextId);
  }

  const showBoardBatchFields = section === 'scheduled' || section === 'board_buttons';

  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        ref={dialogRef}
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-label="Board Automation"
        tabIndex={-1}
      >
        <div className={styles.header}>
          <h2 className={styles.headerTitle}>
            <Zap size={18} color="var(--tb-primary)" aria-hidden="true" />
            <span>Automation</span>
            <span className={styles.boardNamePill}>{board.title}</span>
          </h2>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={handleClose}
            aria-label="Close automation modal"
          >
            <X size={18} />
          </button>
        </div>

        <div className={styles.mobileNavStrip} role="tablist" aria-label="Automation sections">
          {NAV_GROUPS.flatMap((g) => g.items).map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`${styles.mobileNavChip} ${active ? styles.mobileNavChipActive : ''}`}
                onClick={() => handleSwitchSection(item.id)}
              >
                <Icon size={13} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className={styles.workspaceLayout}>
          <aside className={styles.sidebarRail} aria-label="Automation categories">
            {NAV_GROUPS.map((group) => (
              <div key={group.heading}>
                <div className={styles.navGroupLabel}>{group.heading}</div>
                <div className={styles.navGroupItems}>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = section === item.id;
                    const count = item.category
                      ? categoryCounts[item.category] || 0
                      : item.id === 'activity'
                        ? logs.length
                        : item.id === 'suggestions'
                          ? dynamicSuggestions.length
                          : null;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`${styles.navItem} ${active ? styles.navItemActive : ''}`}
                        onClick={() => handleSwitchSection(item.id)}
                      >
                        <span className={styles.navItemLeft}>
                          <Icon size={15} aria-hidden="true" />
                          <span>{item.label}</span>
                        </span>
                        {count !== null && <span className={styles.navCount}>{count}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </aside>

          <div className={styles.bodyPane}>
            <div className={styles.sectionTop}>
              <div>
                <h3 className={styles.sectionHeading}>{meta.title}</h3>
                <p className={styles.sectionSubtitle}>{meta.subtitle}</p>
              </div>
              {meta.cta && !showBuilder && (
                <button
                  type="button"
                  className={styles.primaryBtn}
                  onClick={() => {
                    resetBuilderForSection(section);
                    setShowBuilder(true);
                  }}
                >
                  <Plus size={15} aria-hidden="true" />
                  <span>{meta.cta}</span>
                </button>
              )}
              {section === 'activity' && (
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={loadAutomations}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  <span>Refresh logs</span>
                </button>
              )}
            </div>

            {loading ? (
              <div className={styles.emptyBox}>Loading board automations...</div>
            ) : activeCategory ? (
              <>
                {showBuilder && (
                  <form className={styles.builderCard} onSubmit={handleCreateRule}>
                    <h4 className={styles.builderTitle}>New {meta.title.replace(/s$/, '')}</h4>
                    <div className={styles.fieldRow}>
                      <div>
                        <label htmlFor="auto-rule-name" className={styles.label}>
                          {section.endsWith('buttons') ? 'Button label' : 'Rule name'}
                        </label>
                        <input
                          id="auto-rule-name"
                          type="text"
                          className={styles.input}
                          value={ruleName}
                          onChange={(e) => setRuleName(e.target.value)}
                          required
                        />
                      </div>

                      {section === 'rules' && (
                        <>
                          <div>
                            <label htmlFor="auto-trigger-event" className={styles.label}>
                              Trigger event
                            </label>
                            <select
                              id="auto-trigger-event"
                              className={styles.select}
                              value={triggerEvent}
                              onChange={(e) => setTriggerEvent(e.target.value)}
                            >
                              <option value="card_created_in_list">
                                When a card is created in list
                              </option>
                              <option value="card_moved_to_list">
                                When a card is moved into list
                              </option>
                              <option value="card_added_to_member">
                                When a member is added to a card
                              </option>
                            </select>
                          </div>
                          {triggerEvent !== 'card_added_to_member' && (
                            <div>
                              <label htmlFor="auto-trigger-list" className={styles.label}>
                                Target list
                              </label>
                              <input
                                id="auto-trigger-list"
                                list="board-list-names"
                                className={styles.input}
                                value={triggerListName}
                                onChange={(e) => setTriggerListName(e.target.value)}
                                required
                              />
                            </div>
                          )}
                        </>
                      )}

                      {section === 'scheduled' && (
                        <>
                          <div>
                            <label htmlFor="auto-sched-freq" className={styles.label}>
                              Schedule
                            </label>
                            <select
                              id="auto-sched-freq"
                              className={styles.select}
                              value={triggerEvent}
                              onChange={(e) => setTriggerEvent(e.target.value)}
                            >
                              <option value="scheduled_daily">Every day</option>
                              <option value="scheduled_weekly">Every week</option>
                            </select>
                          </div>
                          {triggerEvent === 'scheduled_weekly' && (
                            <div>
                              <label htmlFor="auto-sched-day" className={styles.label}>
                                Day of week
                              </label>
                              <select
                                id="auto-sched-day"
                                className={styles.select}
                                value={schedDay}
                                onChange={(e) => setSchedDay(e.target.value)}
                              >
                                {[
                                  'Monday',
                                  'Tuesday',
                                  'Wednesday',
                                  'Thursday',
                                  'Friday',
                                  'Saturday',
                                  'Sunday',
                                ].map((d) => (
                                  <option key={d} value={d}>
                                    {d}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                          <div>
                            <label htmlFor="auto-sched-time" className={styles.label}>
                              Time
                            </label>
                            <input
                              id="auto-sched-time"
                              type="time"
                              className={styles.input}
                              value={schedTime}
                              onChange={(e) => setSchedTime(e.target.value)}
                            />
                          </div>
                        </>
                      )}

                      {section === 'due_date' && (
                        <>
                          <div>
                            <label htmlFor="auto-due-cond" className={styles.label}>
                              Timing
                            </label>
                            <select
                              id="auto-due-cond"
                              className={styles.select}
                              value={triggerEvent}
                              onChange={(e) => setTriggerEvent(e.target.value)}
                            >
                              <option value="due_date_moment">The moment a card is due</option>
                              <option value="due_date_before">Before a card is due</option>
                              <option value="due_date_after">After a card is due</option>
                            </select>
                          </div>
                          {triggerEvent !== 'due_date_moment' && (
                            <>
                              <div>
                                <label htmlFor="auto-due-val" className={styles.label}>
                                  Offset
                                </label>
                                <input
                                  id="auto-due-val"
                                  type="number"
                                  min={1}
                                  max={90}
                                  className={styles.input}
                                  value={dueOffsetValue}
                                  onChange={(e) => setDueOffsetValue(e.target.value)}
                                />
                              </div>
                              <div>
                                <label htmlFor="auto-due-unit" className={styles.label}>
                                  Unit
                                </label>
                                <select
                                  id="auto-due-unit"
                                  className={styles.select}
                                  value={dueOffsetUnit}
                                  onChange={(e) => setDueOffsetUnit(e.target.value)}
                                >
                                  <option value="minutes">Minutes</option>
                                  <option value="hours">Hours</option>
                                  <option value="days">Days</option>
                                </select>
                              </div>
                            </>
                          )}
                        </>
                      )}
                    </div>

                    <datalist id="board-list-names">
                      {lists.map((l) => (
                        <option key={l._id} value={l.title} />
                      ))}
                    </datalist>

                    <span className={styles.label}>Actions to perform</span>
                    <div className={styles.actionGrid}>
                      {showBoardBatchFields && (
                        <>
                          <div className={styles.actionOption}>
                            <label className={styles.actionOptionHeader}>
                              <input
                                type="checkbox"
                                checked={useSortList}
                                onChange={(e) => setUseSortList(e.target.checked)}
                              />
                              <span>Sort list cards</span>
                            </label>
                            {useSortList && (
                              <div className={styles.actionOptionFields}>
                                <select
                                  className={styles.select}
                                  value={sortListName}
                                  onChange={(e) => setSortListName(e.target.value)}
                                >
                                  {lists.map((l) => (
                                    <option key={l._id} value={l.title}>
                                      {l.title}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  className={styles.select}
                                  value={sortByMode}
                                  onChange={(e) => setSortByMode(e.target.value)}
                                >
                                  <option value="due_asc">By due date</option>
                                  <option value="title_asc">Alphabetical (A-Z)</option>
                                  <option value="created_desc">Newest first</option>
                                </select>
                              </div>
                            )}
                          </div>

                          <div className={styles.actionOption}>
                            <label className={styles.actionOptionHeader}>
                              <input
                                type="checkbox"
                                checked={useMoveBatch}
                                onChange={(e) => setUseMoveBatch(e.target.checked)}
                              />
                              <span>Move cards between lists</span>
                            </label>
                            {useMoveBatch && (
                              <div className={styles.actionOptionFields}>
                                <select
                                  className={styles.select}
                                  value={batchFromList}
                                  onChange={(e) => setBatchFromList(e.target.value)}
                                >
                                  {lists.map((l) => (
                                    <option key={l._id} value={l.title}>
                                      From: {l.title}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  className={styles.select}
                                  value={batchToList}
                                  onChange={(e) => setBatchToList(e.target.value)}
                                >
                                  {lists.map((l) => (
                                    <option key={l._id} value={l.title}>
                                      To: {l.title}
                                    </option>
                                  ))}
                                </select>
                                <input
                                  type="number"
                                  min={1}
                                  max={50}
                                  className={styles.input}
                                  value={batchLimit}
                                  onChange={(e) => setBatchLimit(e.target.value)}
                                />
                              </div>
                            )}
                          </div>

                          <div className={styles.actionOption}>
                            <label className={styles.actionOptionHeader}>
                              <input
                                type="checkbox"
                                checked={useCreateCard}
                                onChange={(e) => setUseCreateCard(e.target.checked)}
                              />
                              <span>Create a card in list</span>
                            </label>
                            {useCreateCard && (
                              <div className={styles.actionOptionFields}>
                                <select
                                  className={styles.select}
                                  value={createCardListName}
                                  onChange={(e) => setCreateCardListName(e.target.value)}
                                >
                                  {lists.map((l) => (
                                    <option key={l._id} value={l.title}>
                                      {l.title}
                                    </option>
                                  ))}
                                </select>
                                <input
                                  type="text"
                                  className={styles.input}
                                  value={createCardTitle}
                                  onChange={(e) => setCreateCardTitle(e.target.value)}
                                  placeholder="New card title"
                                />
                              </div>
                            )}
                          </div>

                          <div className={styles.actionOption}>
                            <label className={styles.actionOptionHeader}>
                              <input
                                type="checkbox"
                                checked={useArchiveListCards}
                                onChange={(e) => setUseArchiveListCards(e.target.checked)}
                              />
                              <span>Archive all cards in list</span>
                            </label>
                            {useArchiveListCards && (
                              <div className={styles.actionOptionFields}>
                                <select
                                  className={styles.select}
                                  value={archiveListName}
                                  onChange={(e) => setArchiveListName(e.target.value)}
                                >
                                  {lists.map((l) => (
                                    <option key={l._id} value={l.title}>
                                      {l.title}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                          </div>
                        </>
                      )}

                      {!showBoardBatchFields && (
                        <>
                          <div className={styles.actionOption}>
                            <label className={styles.actionOptionHeader}>
                              <input
                                type="checkbox"
                                checked={useLabel}
                                onChange={(e) => setUseLabel(e.target.checked)}
                              />
                              <span>Add label</span>
                            </label>
                            {useLabel && (
                              <div className={styles.actionOptionFields}>
                                <select
                                  className={styles.select}
                                  value={labelColor}
                                  onChange={(e) => setLabelColor(e.target.value)}
                                >
                                  {LABEL_COLORS.map((c) => (
                                    <option key={c} value={c}>
                                      {LABEL_COLOR_MAP[c].defaultName}
                                    </option>
                                  ))}
                                </select>
                                <input
                                  type="text"
                                  className={styles.input}
                                  placeholder="Optional label text"
                                  value={labelName}
                                  onChange={(e) => setLabelName(e.target.value)}
                                />
                              </div>
                            )}
                          </div>

                          <div className={styles.actionOption}>
                            <label className={styles.actionOptionHeader}>
                              <input
                                type="checkbox"
                                checked={useAssign}
                                onChange={(e) => setUseAssign(e.target.checked)}
                              />
                              <span>Assign member</span>
                            </label>
                            {useAssign && (
                              <div className={styles.actionOptionFields}>
                                <select
                                  className={styles.select}
                                  value={assignUserId}
                                  onChange={(e) => setAssignUserId(e.target.value)}
                                >
                                  <option value="__actor__">Me (whoever triggers it)</option>
                                  {(board.members || []).map((m) => (
                                    <option key={m.user?._id} value={m.user?._id}>
                                      {m.user?.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                          </div>

                          <div className={styles.actionOption}>
                            <label className={styles.actionOptionHeader}>
                              <input
                                type="checkbox"
                                checked={useDueDate}
                                onChange={(e) => setUseDueDate(e.target.checked)}
                              />
                              <span>Set due date offset (days from trigger)</span>
                            </label>
                            {useDueDate && (
                              <div className={styles.actionOptionFields}>
                                <input
                                  type="number"
                                  min={0}
                                  max={365}
                                  className={styles.input}
                                  value={dueDays}
                                  onChange={(e) => setDueDays(e.target.value)}
                                />
                              </div>
                            )}
                          </div>

                          <div className={styles.actionOption}>
                            <label className={styles.actionOptionHeader}>
                              <input
                                type="checkbox"
                                checked={useMarkComplete}
                                onChange={(e) => setUseMarkComplete(e.target.checked)}
                              />
                              <span>Mark due date complete</span>
                            </label>
                          </div>

                          <div className={styles.actionOption}>
                            <label className={styles.actionOptionHeader}>
                              <input
                                type="checkbox"
                                checked={useRemoveDueDate}
                                onChange={(e) => setUseRemoveDueDate(e.target.checked)}
                              />
                              <span>Remove due date</span>
                            </label>
                          </div>

                          <div className={styles.actionOption}>
                            <label className={styles.actionOptionHeader}>
                              <input
                                type="checkbox"
                                checked={useRemoveMembers}
                                onChange={(e) => setUseRemoveMembers(e.target.checked)}
                              />
                              <span>Remove all members</span>
                            </label>
                          </div>

                          <div className={styles.actionOption}>
                            <label className={styles.actionOptionHeader}>
                              <input
                                type="checkbox"
                                checked={useChecklist}
                                onChange={(e) => setUseChecklist(e.target.checked)}
                              />
                              <span>Add checklist</span>
                            </label>
                            {useChecklist && (
                              <div className={styles.actionOptionFields}>
                                <input
                                  type="text"
                                  className={styles.input}
                                  placeholder="Checklist title"
                                  value={checklistTitle}
                                  onChange={(e) => setChecklistTitle(e.target.value)}
                                />
                                <input
                                  type="text"
                                  className={styles.input}
                                  placeholder="Items (comma-separated)"
                                  value={checklistItems}
                                  onChange={(e) => setChecklistItems(e.target.value)}
                                />
                              </div>
                            )}
                          </div>

                          <div className={styles.actionOption}>
                            <label className={styles.actionOptionHeader}>
                              <input
                                type="checkbox"
                                checked={useComment}
                                onChange={(e) => setUseComment(e.target.checked)}
                              />
                              <span>Post comment</span>
                            </label>
                            {useComment && (
                              <div className={styles.actionOptionFields}>
                                <input
                                  type="text"
                                  className={styles.input}
                                  value={commentText}
                                  onChange={(e) => setCommentText(e.target.value)}
                                />
                              </div>
                            )}
                          </div>

                          <div className={styles.actionOption}>
                            <label className={styles.actionOptionHeader}>
                              <input
                                type="checkbox"
                                checked={useMove}
                                onChange={(e) => setUseMove(e.target.checked)}
                              />
                              <span>Move card to list</span>
                            </label>
                            {useMove && (
                              <div className={styles.actionOptionFields}>
                                <select
                                  className={styles.select}
                                  value={moveTargetList}
                                  onChange={(e) => setMoveTargetList(e.target.value)}
                                >
                                  {lists.map((l) => (
                                    <option key={l._id} value={l.title}>
                                      {l.title}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  className={styles.select}
                                  value={movePosition}
                                  onChange={(e) => setMovePosition(e.target.value)}
                                >
                                  <option value="bottom">Bottom of list</option>
                                  <option value="top">Top of list</option>
                                </select>
                              </div>
                            )}
                          </div>

                          <div className={styles.actionOption}>
                            <label className={styles.actionOptionHeader}>
                              <input
                                type="checkbox"
                                checked={useNotify}
                                onChange={(e) => setUseNotify(e.target.checked)}
                              />
                              <span>Notify board members</span>
                            </label>
                            {useNotify && (
                              <div className={styles.actionOptionFields}>
                                <input
                                  type="text"
                                  className={styles.input}
                                  value={notifyMessage}
                                  onChange={(e) => setNotifyMessage(e.target.value)}
                                />
                              </div>
                            )}
                          </div>
                        </>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="submit" className={styles.primaryBtn} disabled={saving}>
                        {saving ? 'Saving...' : 'Save'}
                      </button>
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        onClick={() => setShowBuilder(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}

                {visibleRules.length > 0 &&
                  !showBoardBatchFields &&
                  section !== 'due_date' &&
                  cards.length > 0 && (
                    <div className={styles.testTargetBar}>
                      <span className={styles.testTargetLabel}>Test card target:</span>
                      <select
                        aria-label="Select target card for test run"
                        className={styles.testTargetSelect}
                        value={testCardId}
                        onChange={(e) => setTestCardId(e.target.value)}
                      >
                        {cards.map((c) => (
                          <option key={c._id} value={c._id}>
                            {c.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                {visibleRules.length === 0 ? (
                  !showBuilder && (
                    <div className={styles.emptyBox}>
                      No {meta.title.toLowerCase()} configured yet. Click &ldquo;{meta.cta}&rdquo;
                      above or add an example below.
                    </div>
                  )
                ) : (
                  visibleRules.map((rule) => (
                    <div key={rule._id} className={styles.ruleCard}>
                      <div className={styles.ruleHeader}>
                        <div className={styles.ruleTitleWrap}>
                          <span className={styles.ruleTitle}>{rule.name}</span>
                          {rule.runCount > 0 && (
                            <span className={styles.runMeta}>
                              Ran {rule.runCount}x
                              {rule.lastRunAt ? ` · ${formatRelativeTime(rule.lastRunAt)}` : ''}
                            </span>
                          )}
                        </div>
                        <div className={styles.ruleControls}>
                          <button
                            type="button"
                            className={styles.runBtn}
                            disabled={runningRuleId === rule._id}
                            onClick={() => handleRunRule(rule)}
                            title="Test run this automation now"
                          >
                            <Play size={12} aria-hidden="true" />
                            <span>
                              {runningRuleId === rule._id ? 'Running...' : 'Run test'}
                            </span>
                          </button>
                          <button
                            type="button"
                            className={`${styles.toggleBtn} ${
                              rule.enabled ? styles.toggleOn : styles.toggleOff
                            }`}
                            aria-pressed={rule.enabled}
                            onClick={() => handleToggleEnabled(rule)}
                          >
                            {rule.enabled ? 'Enabled' : 'Disabled'}
                          </button>
                          <button
                            type="button"
                            className={styles.deleteIconBtn}
                            aria-label={`Delete ${rule.name}`}
                            onClick={() => handleDeleteRule(rule)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>

                      <div className={styles.ruleTrigger}>{describeTrigger(rule)}</div>

                      <div className={styles.actionChips}>
                        {(rule.actions || []).map((act, idx) => (
                          <span key={idx} className={styles.actionChip}>
                            {describeAction(act, board)}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))
                )}

                {examples.length > 0 && (
                  <div className={styles.examplesBlock}>
                    <h4 className={styles.examplesTitle}>Examples</h4>
                    {examples.map((ex) => {
                      const alreadyAdded = rules.some(
                        (r) => r.name.trim().toLowerCase() === ex.payload.name.trim().toLowerCase()
                      );
                      return (
                        <div key={ex.id} className={styles.exampleCard}>
                          <div className={styles.exampleText}>{ex.text}</div>
                          <button
                            type="button"
                            className={styles.secondaryBtn}
                            disabled={saving || alreadyAdded}
                            onClick={() => handleAddPresetRule(ex.payload)}
                          >
                            {alreadyAdded ? (
                              <>
                                <Check size={13} aria-hidden="true" />
                                <span>Added</span>
                              </>
                            ) : (
                              <>
                                <Plus size={13} aria-hidden="true" />
                                <span>Add</span>
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            ) : section === 'apps' ? (
              <div className={styles.cardsGrid2}>
                <div className={styles.featureCard}>
                  <div>
                    <h4 className={styles.featureTitle}>
                      <Zap size={15} color="var(--tb-primary)" aria-hidden="true" />
                      <span>CRM Pipeline Automation Engine</span>
                    </h4>
                    <p className={styles.featureDesc}>
                      Triggers automatically on card creation, list moves, and member assignments.
                      Runs deduplicated actions with full audit logging.
                    </p>
                  </div>
                  <div>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      onClick={() => handleSwitchSection('rules')}
                    >
                      Configure rules ({categoryCounts.rule})
                    </button>
                  </div>
                </div>

                <div className={styles.featureCard}>
                  <div>
                    <h4 className={styles.featureTitle}>
                      <CreditCard size={15} color="var(--tb-primary)" aria-hidden="true" />
                      <span>Card &amp; Board Custom Buttons</span>
                    </h4>
                    <p className={styles.featureDesc}>
                      Expose 1-click automation shortcuts directly inside every Card Dialog and the
                      Board Header toolbar.
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      onClick={() => handleSwitchSection('card_buttons')}
                    >
                      Card buttons ({categoryCounts.card_button})
                    </button>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      onClick={() => handleSwitchSection('board_buttons')}
                    >
                      Board buttons ({categoryCounts.board_button})
                    </button>
                  </div>
                </div>
              </div>
            ) : section === 'suggestions' ? (
              dynamicSuggestions.length === 0 ? (
                <div className={styles.emptyBox}>
                  You already enabled all suggested automations for this board!
                </div>
              ) : (
                dynamicSuggestions.map((sug) => (
                  <div key={sug.id} className={styles.exampleCard}>
                    <div>
                      <div className={styles.ruleTitle} style={{ fontSize: 14, marginBottom: 4 }}>
                        {sug.title}
                      </div>
                      <div className={styles.exampleText}>{sug.description}</div>
                    </div>
                    <button
                      type="button"
                      className={styles.primaryBtn}
                      disabled={saving}
                      onClick={() => handleAddPresetRule(sug.payload)}
                    >
                      <Plus size={14} aria-hidden="true" />
                      <span>Add rule</span>
                    </button>
                  </div>
                ))
              )
            ) : section === 'reports' ? (
              <>
                <div className={styles.cardsGrid2}>
                  {REPORT_TEMPLATES.map((tpl) => (
                    <div key={tpl.type} className={styles.featureCard}>
                      <div>
                        <h4 className={styles.featureTitle}>
                          <FileBarChart2 size={15} color="var(--tb-primary)" aria-hidden="true" />
                          <span>{tpl.title}</span>
                        </h4>
                        <p className={styles.featureDesc}>{tpl.description}</p>
                      </div>
                      <div>
                        <button
                          type="button"
                          className={styles.primaryBtn}
                          disabled={loadingReportType === tpl.type}
                          onClick={() => handleRunReport(tpl.type)}
                        >
                          {loadingReportType === tpl.type ? 'Generating...' : 'Create report'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {activeReport && (
                  <div className={styles.reportPreview}>
                    <div className={styles.reportPreviewHeader}>
                      <div>
                        <h4 className={styles.builderTitle} style={{ marginBottom: 2 }}>
                          {activeReport.title}
                        </h4>
                        <span className={styles.runMeta}>{activeReport.subtitle}</span>
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="button"
                          className={styles.secondaryBtn}
                          onClick={handleCopyReport}
                        >
                          <Copy size={13} aria-hidden="true" />
                          <span>Copy</span>
                        </button>
                        <button
                          type="button"
                          className={styles.secondaryBtn}
                          onClick={handleDownloadReport}
                        >
                          <Download size={13} aria-hidden="true" />
                          <span>Export .md</span>
                        </button>
                      </div>
                    </div>

                    <div className={styles.reportMetrics}>
                      <span className={styles.reportMetricBadge}>
                        Lists: {activeReport.summary.totalLists}
                      </span>
                      <span className={styles.reportMetricBadge}>
                        Total cards: {activeReport.summary.totalCards}
                      </span>
                      <span className={styles.reportMetricBadge}>
                        Completed: {activeReport.summary.completedCards}
                      </span>
                      <span className={styles.reportMetricBadge}>
                        Matches: {activeReport.summary.matchingCount}
                      </span>
                    </div>

                    <div className={styles.reportRows}>
                      {activeReport.items.length === 0 ? (
                        <div className={styles.emptyBox}>No matching items in this report.</div>
                      ) : activeReport.type === 'snapshot' ? (
                        activeReport.items.map((row) => (
                          <div key={row.listId} className={styles.reportItemRow}>
                            <strong>{row.title}</strong>
                            <span className={styles.runMeta}>
                              {row.totalCards} card(s) · {row.completedCards} completed
                            </span>
                          </div>
                        ))
                      ) : (
                        activeReport.items.map((row) => (
                          <div key={row.cardId} className={styles.reportItemRow}>
                            <span>
                              <strong>[{row.listTitle}]</strong> {row.title}
                            </span>
                            <span className={styles.runMeta}>
                              {row.dueDate
                                ? `Due ${new Date(row.dueDate).toLocaleDateString()}`
                                : 'No due date'}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <>
                <div className={styles.quotaNotice}>
                  <span>
                    Active rules: <strong>{rules.filter((r) => r.enabled).length}</strong> of{' '}
                    <strong>{rules.length}</strong> · Executed events logged on this board:{' '}
                    <strong>{logs.length}</strong>
                  </span>
                </div>

                {logs.length === 0 ? (
                  <div className={styles.emptyBox}>There are no logs.</div>
                ) : (
                  logs.map((log) => {
                    let pillClass = styles.statusSuccess;
                    if (log.status === 'skipped') pillClass = styles.statusSkipped;
                    if (log.status === 'failed') pillClass = styles.statusFailed;

                    return (
                      <div key={log._id} className={styles.logRow}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: 13 }}>
                            {log.ruleName || 'Automation rule'} &middot;{' '}
                            <span style={{ fontWeight: 500 }}>{log.cardTitle || 'Board'}</span>
                          </div>
                          <div
                            style={{ fontSize: 12, color: 'var(--tb-text-subtle)', marginTop: 2 }}
                          >
                            {log.details}
                          </div>
                          <div
                            style={{ fontSize: 11, color: 'var(--tb-text-muted)', marginTop: 3 }}
                          >
                            {formatRelativeTime(log.executedAt)}
                          </div>
                        </div>
                        <span className={`${styles.statusPill} ${pillClass}`}>{log.status}</span>
                      </div>
                    );
                  })
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
