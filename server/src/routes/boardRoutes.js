import { Router } from 'express';
import { z } from 'zod';
import {
  createAutomationRule,
  generateBoardAutomationReport,
  getBoardAutomations,
} from '../controllers/automationController.js';
import {
  createBoard,
  deleteBoard,
  getBoardActivities,
  getBoardById,
  inviteMember,
  listBoards,
  removeMember,
  searchBoardsAndCards,
  toggleStarBoard,
  updateBoard,
  updateBoardLabel,
  updateMemberRole,
} from '../controllers/boardController.js';
import { getBoardCards } from '../controllers/cardController.js';
import { getBoardLists } from '../controllers/listController.js';
import requireAuth from '../middleware/auth.js';
import { requireBoardAccess } from '../middleware/boardMember.js';
import validate from '../middleware/validate.js';
import { LABEL_COLORS } from '../models/Card.js';
import {
  createAutomationSchema,
  generateReportSchema,
} from './automationRoutes.js';

const router = Router();

const safeBackgroundSchema = z
  .string()
  .trim()
  .max(300, 'Background value is too long')
  .refine(
    (val) => {
      if (!val) return true;
      const isHex = /^#[0-9A-Fa-f]{6}$/.test(val);
      const isSafeGradient =
        /^linear-gradient\([0-9a-zA-Z\s,%#-]+\)$/.test(val) &&
        !/url\s*\(/i.test(val) &&
        !/expression\s*\(/i.test(val);
      return isHex || isSafeGradient;
    },
    { message: 'Background must be a valid hex color or linear-gradient' }
  );

const createBoardSchema = {
  body: z.object({
    title: z
      .string({ required_error: 'Board title is required' })
      .trim()
      .min(1, 'Board title is required')
      .max(120, 'Board title must be 120 characters or fewer'),
    background: safeBackgroundSchema.optional(),
    template: z
      .enum([
        'blank',
        'crm_workflow',
        'personal_tracker',
        'sprint_kanban',
        'white_template',
        'sandal_template',
      ])
      .optional(),
    visibility: z.enum(['private', 'workspace', 'public']).optional(),
    workspaceId: z.string().trim().optional(),
  }),
};

const updateBoardSchema = {
  body: z
    .object({
      title: z
        .string()
        .trim()
        .min(1, 'Board title cannot be empty')
        .max(120, 'Board title must be 120 characters or fewer')
        .optional(),
      background: safeBackgroundSchema.optional(),
      visibility: z.enum(['private', 'workspace', 'public']).optional(),
      isArchived: z.boolean().optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided to update',
    }),
};

const inviteMemberSchema = {
  body: z.object({
    email: z
      .string({ required_error: 'Email is required' })
      .trim()
      .toLowerCase()
      .email('Please provide a valid email address'),
    role: z.enum(['owner', 'member']).default('member'),
  }),
};

const updateRoleSchema = {
  body: z.object({
    role: z.enum(['owner', 'member'], {
      required_error: 'Role must be owner or member',
    }),
  }),
};

const updateLabelSchema = {
  body: z.object({
    color: z.enum(LABEL_COLORS),
    name: z.string().trim().max(40).default(''),
  }),
};

router.use(requireAuth);

router.get('/', listBoards);
router.get('/search', searchBoardsAndCards);
router.post('/', validate(createBoardSchema), createBoard);

router.get('/:id', requireBoardAccess('member'), getBoardById);
router.patch('/:id', requireBoardAccess('member'), validate(updateBoardSchema), updateBoard);
router.patch(
  '/:id/labels',
  requireBoardAccess('member'),
  validate(updateLabelSchema),
  updateBoardLabel
);
router.delete('/:id', requireBoardAccess('owner'), deleteBoard);

router.post('/:id/star', requireBoardAccess('member'), toggleStarBoard);
router.patch('/:id/star', requireBoardAccess('member'), toggleStarBoard);

router.post(
  '/:id/members',
  requireBoardAccess('member'),
  validate(inviteMemberSchema),
  inviteMember
);
router.patch(
  '/:id/members/:userId',
  requireBoardAccess('owner'),
  validate(updateRoleSchema),
  updateMemberRole
);
router.delete('/:id/members/:userId', requireBoardAccess('owner'), removeMember);

router.get('/:id/activities', requireBoardAccess('member'), getBoardActivities);
router.get('/:boardId/lists', requireBoardAccess('member'), getBoardLists);
router.get('/:boardId/cards', requireBoardAccess('member'), getBoardCards);
router.get('/:boardId/automations', requireBoardAccess('member'), getBoardAutomations);
router.post(
  '/:boardId/automations',
  requireBoardAccess('member'),
  validate(createAutomationSchema),
  createAutomationRule
);
router.post(
  '/:boardId/automations/report',
  requireBoardAccess('member'),
  validate(generateReportSchema),
  generateBoardAutomationReport
);

export default router;
