import { Router } from 'express';
import { z } from 'zod';
import {
  addAttachment,
  addChecklistItem,
  createCard,
  createChecklist,
  deleteAttachment,
  deleteCard,
  deleteChecklist,
  deleteChecklistItem,
  getCardById,
  moveCard,
  updateCard,
  updateChecklistItem,
} from '../controllers/cardController.js';
import { createComment, getCardComments } from '../controllers/commentController.js';
import requireAuth from '../middleware/auth.js';
import { requireCardAccess } from '../middleware/boardMember.js';
import validate from '../middleware/validate.js';
import { LABEL_COLORS } from '../models/Card.js';

const router = Router();

const labelSchema = z.object({
  color: z.enum(LABEL_COLORS),
  name: z.string().trim().max(40).default(''),
});

const createCardSchema = {
  body: z.object({
    listId: z
      .string({ required_error: 'listId is required' })
      .trim()
      .min(1, 'listId is required'),
    title: z
      .string({ required_error: 'Card title is required' })
      .trim()
      .min(1, 'Card title is required')
      .max(1000, 'Card title must be 1000 characters or fewer'),
    description: z.string().max(20000).optional(),
    labels: z.array(labelSchema).max(20).optional(),
    coverColor: z.union([z.enum(LABEL_COLORS), z.null()]).optional(),
    checklist: z
      .object({
        title: z.string().trim().min(1).max(120),
        items: z
          .array(
            z.object({
              text: z.string().trim().min(1).max(500),
              completed: z.boolean().default(false),
            })
          )
          .max(30)
          .default([]),
      })
      .nullable()
      .optional(),
  }),
};

const updateCardSchema = {
  body: z
    .object({
      title: z
        .string()
        .trim()
        .min(1, 'Card title cannot be empty')
        .max(1000, 'Card title must be 1000 characters or fewer')
        .optional(),
      description: z.string().max(20000).optional(),
      isCompleted: z.boolean().optional(),
      isArchived: z.boolean().optional(),
      dueDate: z.union([z.string().trim().min(1), z.null()]).optional(),
      dueReminder: z.string().trim().max(60).optional(),
      labels: z.array(labelSchema).max(20).optional(),
      coverColor: z.union([z.enum(LABEL_COLORS), z.null()]).optional(),
      members: z.array(z.string()).max(50).optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided to update',
    }),
};

const moveCardSchema = {
  body: z.object({
    targetListId: z
      .string({ required_error: 'targetListId is required' })
      .trim()
      .min(1, 'targetListId is required'),
    targetIndex: z
      .number({ required_error: 'targetIndex is required' })
      .int('targetIndex must be an integer')
      .min(0, 'targetIndex must be 0 or greater'),
  }),
};

const checklistSchema = {
  body: z.object({
    title: z
      .string({ required_error: 'Checklist title is required' })
      .trim()
      .min(1, 'Checklist title is required')
      .max(120, 'Checklist title must be 120 characters or fewer'),
  }),
};

const checklistItemCreateSchema = {
  body: z.object({
    text: z
      .string({ required_error: 'Item text is required' })
      .trim()
      .min(1, 'Item text is required')
      .max(500, 'Item text must be 500 characters or fewer'),
  }),
};

const checklistItemUpdateSchema = {
  body: z
    .object({
      text: z.string().trim().min(1).max(500).optional(),
      completed: z.boolean().optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided',
    }),
};

const attachmentSchema = {
  body: z.object({
    url: z
      .string({ required_error: 'Attachment URL is required' })
      .trim()
      .min(1, 'Attachment URL is required')
      .max(2048, 'URL is too long'),
    title: z.string().trim().max(200).optional(),
  }),
};

const commentSchema = {
  body: z.object({
    text: z
      .string({ required_error: 'Comment text is required' })
      .trim()
      .min(1, 'Comment cannot be empty')
      .max(5000, 'Comment must be 5000 characters or fewer'),
  }),
};

router.use(requireAuth);

router.post('/', validate(createCardSchema), createCard);
router.get('/:id', requireCardAccess('member'), getCardById);
router.patch('/:id', requireCardAccess('member'), validate(updateCardSchema), updateCard);
router.patch('/:id/move', requireCardAccess('member'), validate(moveCardSchema), moveCard);
router.delete('/:id', requireCardAccess('member'), deleteCard);

// Checklist routes
router.post(
  '/:id/checklist',
  requireCardAccess('member'),
  validate(checklistSchema),
  createChecklist
);
router.delete('/:id/checklist', requireCardAccess('member'), deleteChecklist);
router.post(
  '/:id/checklist/items',
  requireCardAccess('member'),
  validate(checklistItemCreateSchema),
  addChecklistItem
);
router.patch(
  '/:id/checklist/items/:itemId',
  requireCardAccess('member'),
  validate(checklistItemUpdateSchema),
  updateChecklistItem
);
router.delete('/:id/checklist/items/:itemId', requireCardAccess('member'), deleteChecklistItem);

// Attachment routes
router.post(
  '/:id/attachments',
  requireCardAccess('member'),
  validate(attachmentSchema),
  addAttachment
);
router.delete('/:id/attachments/:attachmentId', requireCardAccess('member'), deleteAttachment);

// Card Comments routes
router.get('/:id/comments', requireCardAccess('member'), getCardComments);
router.post(
  '/:id/comments',
  requireCardAccess('member'),
  validate(commentSchema),
  createComment
);

export default router;
