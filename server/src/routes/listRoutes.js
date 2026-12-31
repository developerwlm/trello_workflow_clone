import { Router } from 'express';
import { z } from 'zod';
import {
  createList,
  deleteList,
  reorderList,
  sortListCards,
  updateList,
} from '../controllers/listController.js';
import requireAuth from '../middleware/auth.js';
import { requireBoardAccess, requireListAccess } from '../middleware/boardMember.js';
import validate from '../middleware/validate.js';
import { LIST_COLORS } from '../models/List.js';

const router = Router();

const createListSchema = {
  body: z.object({
    boardId: z
      .string({ required_error: 'boardId is required' })
      .trim()
      .min(1, 'boardId is required'),
    title: z
      .string({ required_error: 'List title is required' })
      .trim()
      .min(1, 'List title is required')
      .max(120, 'List title must be 120 characters or fewer'),
  }),
};

const updateListSchema = {
  body: z
    .object({
      title: z
        .string()
        .trim()
        .min(1, 'List title cannot be empty')
        .max(120, 'List title must be 120 characters or fewer')
        .optional(),
      color: z.enum(LIST_COLORS).optional(),
      isCollapsed: z.boolean().optional(),
      isArchived: z.boolean().optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided to update',
    }),
};

const reorderListSchema = {
  body: z.object({
    targetIndex: z
      .number({ required_error: 'targetIndex is required' })
      .int('targetIndex must be an integer')
      .min(0, 'targetIndex must be 0 or greater'),
  }),
};

const sortListSchema = {
  body: z.object({
    sortBy: z.enum(['created_desc', 'created_asc', 'title_asc', 'due_asc']).default('due_asc'),
  }),
};

router.use(requireAuth);

router.post(
  '/',
  validate(createListSchema),
  requireBoardAccess('member', (req) => req.body.boardId),
  createList
);

router.patch('/:id', requireListAccess('member'), validate(updateListSchema), updateList);
router.patch(
  '/:id/reorder',
  requireListAccess('member'),
  validate(reorderListSchema),
  reorderList
);
router.post(
  '/:id/sort',
  requireListAccess('member'),
  validate(sortListSchema),
  sortListCards
);
router.delete('/:id', requireListAccess('member'), deleteList);

export default router;
