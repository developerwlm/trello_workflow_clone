import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const QA_ROOT = path.resolve(__dirname, '..');
const PROJECT_ROOT = path.resolve(QA_ROOT, '..');
const CLIENT_SRC = path.join(PROJECT_ROOT, 'client', 'src');
const SERVER_SRC = path.join(PROJECT_ROOT, 'server', 'src');
const INVENTORIES_DIR = path.join(QA_ROOT, 'inventories');

fs.mkdirSync(INVENTORIES_DIR, { recursive: true });

function readText(filePath) {
  return fs.readFileSync(filePath, 'utf8');
}

function listFiles(dir, extFilter = null) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFiles(full, extFilter));
    } else if (!extFilter || extFilter.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

function discoverFrontend() {
  const appSource = readText(path.join(CLIENT_SRC, 'App.jsx'));
  const routeRegex = /path="([^"]+)"/g;
  const routes = [];
  let match;
  while ((match = routeRegex.exec(appSource)) !== null) {
    routes.push(match[1]);
  }

  const pageFiles = listFiles(path.join(CLIENT_SRC, 'pages'), ['.jsx']);
  const componentFiles = listFiles(path.join(CLIENT_SRC, 'components'), ['.jsx']);
  const apiFiles = listFiles(path.join(CLIENT_SRC, 'api'), ['.js']);
  const hookFiles = listFiles(path.join(CLIENT_SRC, 'hooks'), ['.js']);
  const contextFiles = listFiles(path.join(CLIENT_SRC, 'context'), ['.jsx']);

  const interactiveElements = {
    forms: 0,
    buttons: 0,
    inputs: 0,
    selects: 0,
    modalsOrDialogs: 0,
    tables: 0,
  };

  const featureTags = new Set();

  for (const file of [...pageFiles, ...componentFiles]) {
    const content = readText(file);
    interactiveElements.forms += (content.match(/<form\b/g) || []).length;
    interactiveElements.buttons += (content.match(/<button\b/g) || []).length;
    interactiveElements.inputs += (content.match(/<input\b|<textarea\b/g) || []).length;
    interactiveElements.selects += (content.match(/<select\b/g) || []).length;
    interactiveElements.modalsOrDialogs += (content.match(/role="dialog"/g) || []).length;
    interactiveElements.tables += (content.match(/<table\b/g) || []).length;

    if (/search/i.test(content)) featureTags.add('search');
    if (/filter/i.test(content)) featureTags.add('filters');
    if (/DragDropContext/i.test(content)) featureTags.add('drag_and_drop');
    if (/role="tablist"/.test(content)) featureTags.add('tabs');
    if (/type="file"|Blob|download/i.test(content)) featureTags.add('file_export_download');
    if (/type="date"/i.test(content)) featureTags.add('date_pickers');
  }

  return {
    discoveredAt: new Date().toISOString(),
    framework: 'React 18 + Vite 6 + react-router-dom v6',
    routes: [...new Set(routes)].filter((r) => r !== '*'),
    routeAliasesCount: routes.length,
    pages: pageFiles.map((f) => path.relative(CLIENT_SRC, f).replace(/\\/g, '/')),
    components: componentFiles.map((f) => path.relative(CLIENT_SRC, f).replace(/\\/g, '/')),
    apiServices: apiFiles.map((f) => path.relative(CLIENT_SRC, f).replace(/\\/g, '/')),
    hooks: hookFiles.map((f) => path.relative(CLIENT_SRC, f).replace(/\\/g, '/')),
    contexts: contextFiles.map((f) => path.relative(CLIENT_SRC, f).replace(/\\/g, '/')),
    interactiveElements,
    discoveredCapabilities: [...featureTags],
  };
}

function discoverBackend() {
  const appSource = readText(path.join(SERVER_SRC, 'app.js'));
  const mountRegex = /app\.use\(\s*'([^']+)'\s*,\s*(\w+)\s*\)/g;
  const varImportRegex = /import\s+(\w+)\s+from\s+'\.\/routes\/([^']+)'/g;

  const routeVarToFile = {};
  let m;
  while ((m = varImportRegex.exec(appSource)) !== null) {
    routeVarToFile[m[1]] = m[2];
  }

  const fileToPrefix = {};
  while ((m = mountRegex.exec(appSource)) !== null) {
    const prefix = m[1];
    const varName = m[2];
    if (routeVarToFile[varName]) {
      fileToPrefix[routeVarToFile[varName]] = prefix;
    }
  }

  const endpoints = [
    {
      method: 'GET',
      path: '/api/health',
      sourceFile: 'app.js',
      authRequired: false,
      middleware: [],
    },
  ];

  const routeFiles = listFiles(path.join(SERVER_SRC, 'routes'), ['.js']);
  for (const routeFile of routeFiles) {
    const baseName = path.basename(routeFile);
    const prefix = fileToPrefix[baseName] || '/api';
    const content = readText(routeFile);
    const hasGlobalAuth = /router\.use\(\s*requireAuth\s*\)/.test(content);

    // Match multi-line router.<method>('path', ...handler)
    const epRegex = /router\.(get|post|put|patch|delete)\(\s*'([^']+)'([\s\S]*?)\);/g;
    let ep;
    while ((ep = epRegex.exec(content)) !== null) {
      const method = ep[1].toUpperCase();
      const subPath = ep[2] === '/' ? '' : ep[2];
      const fullPath = `${prefix}${subPath}`;
      const argsBlock = ep[3];

      const middleware = [];
      if (hasGlobalAuth || /requireAuth/.test(argsBlock)) middleware.push('requireAuth');
      if (/requireBoardAccess\('owner'\)/.test(argsBlock)) middleware.push('requireBoardAccess:owner');
      else if (/requireBoardAccess\('member'/.test(argsBlock)) middleware.push('requireBoardAccess:member');
      if (/requireListAccess/.test(argsBlock)) middleware.push('requireListAccess');
      if (/requireCardAccess/.test(argsBlock)) middleware.push('requireCardAccess');
      if (/requireCommentAccess/.test(argsBlock)) middleware.push('requireCommentAccess');
      if (/requireAutomationAccess/.test(argsBlock)) middleware.push('requireAutomationAccess');
      if (/validate\(/.test(argsBlock)) middleware.push('zodValidate');
      if (/authLimiter/.test(argsBlock)) middleware.push('authLimiter');
      if (/passwordResetLimiter/.test(argsBlock)) middleware.push('passwordResetLimiter');
      if (/ensureGoogleOAuth/.test(argsBlock)) middleware.push('ensureGoogleOAuth');

      const controllerMatch = argsBlock.match(/,\s*(\w+)\s*$/);
      endpoints.push({
        method,
        path: fullPath,
        sourceFile: `routes/${baseName}`,
        handler: controllerMatch ? controllerMatch[1] : 'inline',
        authRequired: hasGlobalAuth || /requireAuth/.test(argsBlock),
        middleware,
      });
    }
  }

  const controllers = listFiles(path.join(SERVER_SRC, 'controllers'), ['.js']).map((f) =>
    path.basename(f)
  );
  const middlewares = listFiles(path.join(SERVER_SRC, 'middleware'), ['.js']).map((f) =>
    path.basename(f)
  );
  const utilities = listFiles(path.join(SERVER_SRC, 'utils'), ['.js']).map((f) =>
    path.basename(f)
  );

  return {
    discoveredAt: new Date().toISOString(),
    framework: 'Express 4 + Mongoose 8 + Passport Google OAuth 2.0 + Zod',
    totalEndpoints: endpoints.length,
    endpoints,
    controllers,
    middlewares,
    utilities,
    integrations: [
      'MongoDB (Mongoose)',
      'Google OAuth 2.0 (passport-google-oauth20)',
      'Email / SMTP Reset Mailer (nodemailer + dev console fallback)',
      'JSON File Export Downloads (/api/users/me/export, workspace export)',
      'Board Automation Engine (rules, scheduled, due_date, card/board buttons)',
    ],
  };
}

function discoverDatabase() {
  const modelFiles = listFiles(path.join(SERVER_SRC, 'models'), ['.js']);
  const models = [];

  for (const file of modelFiles) {
    const content = readText(file);
    const name = path.basename(file, '.js');
    const indexMatches = [...content.matchAll(/\.index\(\s*\{([^}]+)\}/g)].map((x) =>
      x[1].trim().replace(/\s+/g, ' ')
    );
    const refs = [...new Set([...content.matchAll(/ref:\s*'([^']+)'/g)].map((x) => x[1]))];
    const enums = [...content.matchAll(/enum:\s*([^\n,]+)/g)].map((x) => x[1].trim());
    const hasUnique = /unique:\s*true/.test(content);

    models.push({
      model: name,
      file: `models/${name}.js`,
      references: refs,
      indexes: indexMatches,
      hasUniqueConstraints: hasUnique,
      enumRulesCount: enums.length,
    });
  }

  return {
    discoveredAt: new Date().toISOString(),
    engine: 'MongoDB + Mongoose',
    totalModels: models.length,
    models,
  };
}

function discoverUserRoles() {
  return {
    discoveredAt: new Date().toISOString(),
    roles: [
      {
        id: 'unauthenticated',
        label: 'Unauthenticated Visitor',
        scope: 'public',
        permissions: ['View /login, /register, /forgot-password, /reset-password', 'GET /api/health, /api/auth/providers, /api/auth/session'],
        restrictions: ['Blocked from /boards, /u/*, /workspace/*, and all protected /api/* routes (401)'],
      },
      {
        id: 'board_owner',
        label: 'Board Owner',
        scope: 'board',
        permissions: ['Full board read/write', 'Invite/promote/remove board members', 'Delete board', 'Delete any comment', 'Update board labels & visibility'],
        restrictions: ['Cannot delete/demote sole remaining board owner', 'Restricted if Workspace admin_only deletion policy enabled'],
      },
      {
        id: 'board_member',
        label: 'Board Member',
        scope: 'board',
        permissions: ['View & edit board', 'Manage lists, cards, checklists, attachments, automations', 'Edit/delete own comments', 'Invite normal members'],
        restrictions: ['Cannot delete board (403)', 'Cannot invite/promote owners (403)', 'Cannot remove members or delete other users comments (403)'],
      },
      {
        id: 'workspace_admin',
        label: 'Workspace Admin',
        scope: 'workspace',
        permissions: ['Update Workspace name/slug/visibility/settings', 'Invite members', 'Change member roles (admin/normal)', 'Remove members', 'Create/delete restricted boards'],
        restrictions: ['Cannot remove or demote last remaining admin (400)'],
      },
      {
        id: 'workspace_normal',
        label: 'Workspace Normal Member',
        scope: 'workspace',
        permissions: ['View workspace details & member roster', 'Leave workspace', 'Create boards when boardCreationRestriction=any_member'],
        restrictions: ['Cannot edit Workspace settings (403)', 'Cannot invite/promote/remove other workspace members (403)', 'Cannot create boards when admin_only (403)'],
      },
      {
        id: 'external_guest',
        label: 'External Guest / Non-Member',
        scope: 'cross_workspace',
        permissions: ['Access explicitly shared boards (appears in GUEST WORKSPACES)', 'Receive board_invite notifications'],
        restrictions: ['Blocked from unshared private/workspace boards (403)', 'Blocked from modifying owner workspace settings (403)'],
      },
    ],
  };
}

function discoverWorkflows() {
  return {
    discoveredAt: new Date().toISOString(),
    workflows: [
      { id: 'WF-01', name: 'User Registration, Login, Session Refresh & Logout', layers: ['Frontend', 'API', 'Auth', 'MongoDB'] },
      { id: 'WF-02', name: 'Forgot Password & Single-Use Token Reset Flow', layers: ['Frontend', 'API', 'Email Service', 'MongoDB'] },
      { id: 'WF-03', name: 'Boards Hub, Templates Gallery, Home Feed & Closed Boards Restore/Delete', layers: ['Frontend', 'API', 'MongoDB'] },
      { id: 'WF-04', name: 'Workspace Management, Member Role RBAC & Policy Settings', layers: ['Frontend', 'API', 'RBAC', 'MongoDB'] },
      { id: 'WF-05', name: 'Board Creation (Background + Visibility) & Cross-Workspace Guest Sharing', layers: ['Frontend', 'API', 'Notifications', 'MongoDB'] },
      { id: 'WF-06', name: 'Kanban Lists CRUD, Color Tints, Collapse, Sort & Position Reorder', layers: ['Frontend', 'API', 'MongoDB'] },
      { id: 'WF-07', name: 'Cards CRUD, Checklists, Attachments Validation, Comments & Cross-List Move', layers: ['Frontend', 'API', 'MongoDB'] },
      { id: 'WF-08', name: 'Automation Engine (Rules, Card/Board Buttons, Scheduled/Due Reports)', layers: ['Frontend', 'API', 'Automation Engine', 'Notifications', 'MongoDB'] },
      { id: 'WF-09', name: 'Board Alternate Views (Table, Calendar, Dashboard Charts, Timeline) & Filters', layers: ['Frontend', 'UI'] },
      { id: 'WF-10', name: 'User Profile Hub (/u/:username/*), Colorblind Mode, Sessions & JSON Exports', layers: ['Frontend', 'API', 'File Download', 'MongoDB'] },
    ],
  };
}

const frontendInv = discoverFrontend();
const backendInv = discoverBackend();
const dbInv = discoverDatabase();
const roleInv = discoverUserRoles();
const workflowInv = discoverWorkflows();

fs.writeFileSync(path.join(INVENTORIES_DIR, 'frontend-inventory.json'), JSON.stringify(frontendInv, null, 2));
fs.writeFileSync(path.join(INVENTORIES_DIR, 'backend-api-inventory.json'), JSON.stringify(backendInv, null, 2));
fs.writeFileSync(path.join(INVENTORIES_DIR, 'database-inventory.json'), JSON.stringify(dbInv, null, 2));
fs.writeFileSync(path.join(INVENTORIES_DIR, 'user-role-inventory.json'), JSON.stringify(roleInv, null, 2));
fs.writeFileSync(path.join(INVENTORIES_DIR, 'workflow-inventory.json'), JSON.stringify(workflowInv, null, 2));

console.log(
  JSON.stringify(
    {
      routes: frontendInv.routes.length,
      pages: frontendInv.pages.length,
      components: frontendInv.components.length,
      endpoints: backendInv.totalEndpoints,
      models: dbInv.totalModels,
      roles: roleInv.roles.length,
      workflows: workflowInv.workflows.length,
    },
    null,
    2
  )
);
