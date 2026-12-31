import { connectDB, disconnectDB } from '../config/db.js';
import { hashPassword } from '../security/authentication/passwordSecurity.js';
import env from '../config/env.js';
import Activity from '../models/Activity.js';
import AutomationLog from '../models/AutomationLog.js';
import AutomationRule from '../models/AutomationRule.js';
import Board from '../models/Board.js';
import Card from '../models/Card.js';
import Comment from '../models/Comment.js';
import List from '../models/List.js';
import Notification from '../models/Notification.js';
import User from '../models/User.js';
import Workspace from '../models/Workspace.js';
import { runAutomationsForCard } from './automationRunner.js';

const WORKFLOW_LIST_TITLES = [
  'Project Requirements',
  'Product Backlog',
  'To Do',
  'In Progress',
  'Code Review',
  'Testing',
  'Bug Fixing',
  'Completed',
  'On Hold',
];

export async function runSeed({ forceReset = true, silent = false } = {}) {
  const passwordHash = await hashPassword('Password123!');

  if (forceReset) {
    await Promise.all([
      User.deleteMany({
        email: {
          $in: [
            'mathesh@taskboard.dev',
            'priya@taskboard.dev',
            'alex@taskboard.dev',
          ],
        },
      }),
      Board.deleteMany({
        title: {
          $in: ['General Business CRM – Development', 'My Trello board'],
        },
      }),
      Workspace.deleteMany({ shortName: 'taskboard_workspace' }),
    ]);
  }

  let owner = await User.findOne({ email: 'mathesh@taskboard.dev' });
  if (!owner) {
    owner = await User.create({
      name: 'Mathesh M',
      username: 'matheshm4',
      bio: 'Full-stack engineer managing CRM & sprint workflows on TaskBoard.',
      email: 'mathesh@taskboard.dev',
      passwordHash,
      securityRole: 'security_admin',
    });
  }

  let priya = await User.findOne({ email: 'priya@taskboard.dev' });
  if (!priya) {
    priya = await User.create({
      name: 'Priya Nair',
      username: 'priyanair',
      email: 'priya@taskboard.dev',
      passwordHash,
    });
  }

  let alex = await User.findOne({ email: 'alex@taskboard.dev' });
  if (!alex) {
    alex = await User.create({
      name: 'Alex Morgan',
      username: 'alexmorgan',
      email: 'alex@taskboard.dev',
      passwordHash,
    });
  }

  // Clean orphaned artifacts for a previously seeded CRM board if forceReset is false
  const existingBoard = await Board.findOne({
    title: 'General Business CRM – Development',
    owner: owner._id,
  });

  if (existingBoard && !forceReset) {
    if (!silent) {
      console.info('[TaskBoard Seed] Demo board already exists. Pass --reset to recreate.');
    }
    return { board: existingBoard, users: { owner, priya, alex } };
  }

  if (existingBoard) {
    await Promise.all([
      List.deleteMany({ board: existingBoard._id }),
      Card.deleteMany({ board: existingBoard._id }),
      Comment.deleteMany({ board: existingBoard._id }),
      Activity.deleteMany({ board: existingBoard._id }),
      AutomationRule.deleteMany({ board: existingBoard._id }),
      AutomationLog.deleteMany({ board: existingBoard._id }),
      Notification.deleteMany({ board: existingBoard._id }),
      Board.deleteOne({ _id: existingBoard._id }),
    ]);
  }

  if (!existingBoard) {
    // Also remove stale secondary demo board when doing fresh seed
    const oldSecondary = await Board.findOne({ title: 'My Trello board', owner: owner._id });
    if (oldSecondary) {
      await Promise.all([
        List.deleteMany({ board: oldSecondary._id }),
        Card.deleteMany({ board: oldSecondary._id }),
        Board.deleteOne({ _id: oldSecondary._id }),
      ]);
    }
  }

  let workspace = await Workspace.findOne({ owner: owner._id });
  if (!workspace || forceReset) {
    if (forceReset && workspace) {
      await Workspace.deleteOne({ _id: workspace._id });
    }
    workspace = await Workspace.create({
      name: 'TaskBoard Workspace',
      shortName: 'taskboard_workspace',
      description: 'Central workspace for CRM development, sprint tracking, and personal planning.',
      visibility: 'private',
      owner: owner._id,
      members: [
        { user: owner._id, role: 'admin', joinedAt: new Date() },
        { user: priya._id, role: 'normal', joinedAt: new Date() },
        { user: alex._id, role: 'normal', joinedAt: new Date() },
      ],
    });
  }

  const board = await Board.create({
    title: 'General Business CRM – Development',
    background: 'linear-gradient(135deg, #0079BF 0%, #0C3953 100%)',
    visibility: 'workspace',
    workspace: workspace._id,
    owner: owner._id,
    members: [
      { user: owner._id, role: 'owner', joinedAt: new Date() },
      { user: priya._id, role: 'member', joinedAt: new Date() },
      { user: alex._id, role: 'member', joinedAt: new Date() },
    ],
    starredBy: [owner._id],
    lastViewedBy: [{ user: owner._id, viewedAt: new Date() }],
    labels: [
      { color: 'green', name: 'Feature' },
      { color: 'yellow', name: 'Needs Review' },
      { color: 'orange', name: 'Priority' },
      { color: 'red', name: 'Bug' },
      { color: 'purple', name: 'Automation' },
      { color: 'blue', name: 'Backend' },
    ],
  });

  const listsByTitle = new Map();
  for (let i = 0; i < WORKFLOW_LIST_TITLES.length; i += 1) {
    const title = WORKFLOW_LIST_TITLES[i];
    const list = await List.create({
      title,
      board: board._id,
      position: (i + 1) * 1000,
    });
    listsByTitle.set(title, list);
  }

  const automationRule = await AutomationRule.create({
    board: board._id,
    name: 'New To Do Card Automation',
    enabled: true,
    trigger: {
      event: 'card_created_in_list',
      listName: 'To Do',
    },
    actions: [
      { type: 'add_label', payload: { color: 'blue', name: 'Backend' } },
      { type: 'assign_member', payload: { userId: priya._id.toString() } },
      { type: 'set_due_date_days', payload: { days: 3, reminder: '1 Day before' } },
      {
        type: 'add_checklist',
        payload: {
          title: 'Triage Checklist',
          items: ['Review acceptance criteria', 'Confirm assignee', 'Estimate effort'],
        },
      },
      {
        type: 'post_comment',
        payload: { text: 'Automated triage applied on entry to To Do.' },
      },
      {
        type: 'notify_members',
        payload: { message: 'New To Do card requires triage' },
      },
    ],
    createdBy: owner._id,
  });

  const reqCard = await Card.create({
    title: 'Define CRM Lead Pipeline & Role Permissions',
    description:
      'Document owner vs member authorization rules, pipeline stages, and API validation contracts.',
    board: board._id,
    list: listsByTitle.get('Project Requirements')._id,
    position: 1000,
    labels: [{ color: 'green', name: 'Feature' }],
    members: [owner._id],
    attachments: [
      {
        title: 'TaskBoard Architecture Spec',
        url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP',
      },
    ],
  });

  const backlogCard = await Card.create({
    title: 'Add CSV Export for Quarterly Sales Reports',
    description: 'Support downloading filtered customer records from the CRM dashboard.',
    board: board._id,
    list: listsByTitle.get('Product Backlog')._id,
    position: 1000,
    labels: [{ color: 'orange', name: 'Priority' }],
    members: [alex._id],
    dueDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
  });

  // Card in To Do triggers the seeded automation rule
  const todoCard = await Card.create({
    title: 'Implement OAuth 2.0 Account Linking & Refresh Rotation',
    description:
      'Automatically link Google logins to matching email accounts without creating duplicate users.',
    board: board._id,
    list: listsByTitle.get('To Do')._id,
    position: 1000,
  });

  await runAutomationsForCard({
    board,
    card: todoCard,
    list: listsByTitle.get('To Do'),
    event: 'card_created_in_list',
    actorId: owner._id,
  });

  const inProgressCard = await Card.create({
    title: 'Build Drag-and-Drop Board Canvas with Midpoint Reordering',
    description: 'Ensure list and card order persist cleanly across page reloads.',
    board: board._id,
    list: listsByTitle.get('In Progress')._id,
    position: 1000,
    labels: [
      { color: 'green', name: 'Feature' },
      { color: 'purple', name: 'Automation' },
    ],
    members: [owner._id, priya._id],
    dueDate: new Date(Date.now() + 12 * 60 * 60 * 1000), // Due soon (< 24h)
    checklist: {
      title: 'Implementation Steps',
      items: [
        { text: 'Set up @hello-pangea/dnd horizontal columns', completed: true },
        { text: 'Persist midpoint numeric positions', completed: true },
        { text: 'Add automatic rebalance when gap < 0.001', completed: false },
      ],
    },
  });

  const bugCard = await Card.create({
    title: 'Fix Overdue Filter Highlight on Mobile Safari',
    description: 'Verify overdue badge turns red and matches Overdue filter accurately.',
    board: board._id,
    list: listsByTitle.get('Bug Fixing')._id,
    position: 1000,
    labels: [{ color: 'red', name: 'Bug' }],
    members: [alex._id],
    dueDate: new Date(Date.now() - 24 * 60 * 60 * 1000), // Overdue
  });

  const completedCard = await Card.create({
    title: 'to create the full stack project for Dev CRM',
    description: 'Baseline production project scaffold and database indexing.',
    board: board._id,
    list: listsByTitle.get('Completed')._id,
    position: 1000,
    isCompleted: true,
    labels: [{ color: 'green', name: 'Feature' }],
    members: [owner._id],
  });

  await Comment.create({
    card: inProgressCard._id,
    board: board._id,
    author: priya._id,
    text: 'Verified horizontal list drag-and-drop and cross-list card tilt animation.',
  });

  await Activity.insertMany([
    {
      board: board._id,
      actor: owner._id,
      type: 'board.created',
      message: `${owner.name} created this board with the 9-stage CRM workflow`,
    },
    {
      board: board._id,
      card: reqCard._id,
      actor: owner._id,
      type: 'card.created',
      message: `${owner.name} added this card to Project Requirements`,
    },
    {
      board: board._id,
      card: backlogCard._id,
      actor: alex._id,
      type: 'card.created',
      message: `${alex.name} added this card to Product Backlog`,
    },
    {
      board: board._id,
      card: bugCard._id,
      actor: alex._id,
      type: 'card.moved',
      message: `${alex.name} moved this card from Testing to Bug Fixing`,
    },
    {
      board: board._id,
      card: completedCard._id,
      actor: owner._id,
      type: 'card.updated',
      message: `${owner.name} marked this card complete`,
    },
  ]);

  const personalBoard = await Board.create({
    title: 'My Trello board',
    background: 'linear-gradient(135deg, #4B3167 0%, #8F3F7B 55%, #B26191 100%)',
    visibility: 'workspace',
    workspace: workspace._id,
    owner: owner._id,
    members: [{ user: owner._id, role: 'owner', joinedAt: new Date() }],
    lastViewedBy: [{ user: owner._id, viewedAt: new Date(Date.now() - 2 * 60 * 60 * 1000) }],
  });

  await List.insertMany([
    { title: 'Today', color: 'yellow', board: personalBoard._id, position: 1000 },
    { title: 'This Week', color: 'green', board: personalBoard._id, position: 2000 },
    { title: 'Later', color: 'gray', board: personalBoard._id, position: 3000 },
  ]);

  if (!silent) {
    console.info('[TaskBoard Seed] Demo data seeded successfully!');
    console.info('  Workspace: TaskBoard Workspace');
    console.info('  Boards: General Business CRM – Development (9 workflow lists), My Trello board');
    console.info(`  Enabled Rule: ${automationRule.name}`);
    console.info('  Demo Users (password: Password123!):');
    console.info('    Owner : mathesh@taskboard.dev');
    console.info('    Member: priya@taskboard.dev');
    console.info('    Member: alex@taskboard.dev');
  }

  return { board, users: { owner, priya, alex }, automationRule };
}

// Execute when invoked directly from CLI
const isCliEntry =
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());

if (isCliEntry) {
  connectDB(env.mongoUri)
    .then(() => runSeed({ forceReset: true }))
    .then(async () => {
      await disconnectDB();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('[TaskBoard Seed] Error:', err);
      await disconnectDB();
      process.exit(1);
    });
}
