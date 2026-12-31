import { Router } from 'express';
import { z } from 'zod';
import { deleteComment, updateComment } from '../controllers/commentController.js';
import requireAuth from '../middleware/auth.js';
import { requireCommentAccess } from '../middleware/boardMember.js';
import validate from '../middleware/validate.js';

const router = Router();

const updateCommentSchema = {
  body: z.object({
    text: z
      .string({ required_error: 'Comment text is required' })
      .trim()
      .min(1, 'Comment cannot be empty')
      .max(5000, 'Comment must be 5000 characters or fewer'),
  }),
};

router.use(requireAuth);

router.patch('/:id', requireCommentAccess(), validate(updateCommentSchema), updateComment);
router.delete('/:id', requireCommentAccess(), deleteComment);

export default router;
