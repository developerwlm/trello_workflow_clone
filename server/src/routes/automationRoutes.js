import { Router } from 'express';
import { z } from 'zod';
import {
  createAutomationRule,
  deleteAutomationRule,
  getBoardAutomations,
  runAutomationRuleNow,
  updateAutomationRule,
} from '../controllers/automationController.js';
import requireAuth from '../middleware/auth.js';
import { requireAutomationAccess, requireBoardAccess } from '../middleware/boardMember.js';
import validate from '../middleware/validate.js';
import {
  AUTOMATION_ACTION_TYPES,
  AUTOMATION_CATEGORIES,
  AUTOMATION_TRIGGER_EVENTS,
} from '../models/AutomationRule.js';

const router = Router();

export const automationActionSchema = z.object({
  type: z.enum(AUTOMATION_ACTION_TYPES),
  payload: z.record(z.any()).default({}),
});

export const automationTriggerSchema = z
  .object({
    event: z.enum(AUTOMATION_TRIGGER_EVENTS),
    listName: z.string().trim().max(120).optional().default(''),
    schedule: z.record(z.any()).optional().default({}),
  })
  .refine(
    (t) =>
      !['card_created_in_list', 'card_moved_to_list'].includes(t.event) ||
      Boolean(t.listName && t.listName.trim().length > 0),
    {
      message: 'Trigger list name is required for list rules',
      path: ['listName'],
    }
  );

export const createAutomationSchema = {
  body: z.object({
    name: z
      .string({ required_error: 'Rule name is required' })
      .trim()
      .min(1, 'Rule name is required')
      .max(140, 'Rule name must be 140 characters or fewer'),
    category: z.enum(AUTOMATION_CATEGORIES).default('rule'),
    enabled: z.boolean().default(true),
    trigger: automationTriggerSchema,
    actions: z
      .array(automationActionSchema)
      .min(1, 'At least one automation action is required')
      .max(10, 'Maximum 10 actions per rule'),
  }),
};

export const generateReportSchema = {
  body: z.object({
    type: z.enum(['snapshot', 'due_soon', 'overdue', 'my_cards']).default('snapshot'),
  }),
};

const runAutomationSchema = {
  body: z
    .object({
      cardId: z.string().trim().optional().nullable(),
    })
    .optional(),
};

const updateAutomationSchema = {
  body: z
    .object({
      name: z.string().trim().min(1).max(140).optional(),
      category: z.enum(AUTOMATION_CATEGORIES).optional(),
      enabled: z.boolean().optional(),
      trigger: automationTriggerSchema.optional(),
      actions: z.array(automationActionSchema).min(1).max(10).optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided',
    }),
};

router.use(requireAuth);

router.get(
  '/board/:boardId',
  requireBoardAccess('member'),
  getBoardAutomations
);
router.post(
  '/board/:boardId',
  requireBoardAccess('member'),
  validate(createAutomationSchema),
  createAutomationRule
);
router.post(
  '/:id/run',
  requireAutomationAccess('member'),
  validate(runAutomationSchema),
  runAutomationRuleNow
);
router.patch(
  '/:id',
  requireAutomationAccess('member'),
  validate(updateAutomationSchema),
  updateAutomationRule
);
router.delete('/:id', requireAutomationAccess('member'), deleteAutomationRule);

export default router;
