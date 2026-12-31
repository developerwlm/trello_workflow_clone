import { Router } from 'express';
import { z } from 'zod';
import {
  createWorkspace,
  getWorkspaceById,
  inviteWorkspaceMember,
  listWorkspaces,
  removeWorkspaceMember,
  updateWorkspace,
  updateWorkspaceMemberRole,
} from '../controllers/workspaceController.js';
import requireAuth from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import isValidHttpUrl from '../utils/urlValidator.js';

const router = Router();

const safeOptionalWebsite = z
  .string()
  .trim()
  .max(300, 'Website URL cannot exceed 300 characters')
  .refine((val) => !val || isValidHttpUrl(val), {
    message: 'Website must be a valid http or https URL',
  });

const createWorkspaceSchema = {
  body: z.object({
    name: z
      .string({ required_error: 'Workspace name is required' })
      .trim()
      .min(1, 'Workspace name cannot be empty')
      .max(100, 'Workspace name must be 100 characters or fewer'),
    shortName: z
      .string()
      .trim()
      .toLowerCase()
      .min(2, 'Short name must be at least 2 characters')
      .max(60, 'Short name must be 60 characters or fewer')
      .regex(/^[a-z0-9_-]+$/, 'Short name may only contain letters, numbers, dashes, and underscores')
      .optional(),
    website: safeOptionalWebsite.optional(),
    description: z.string().trim().max(500).optional(),
    visibility: z.enum(['private', 'public']).optional(),
  }),
};

const updateWorkspaceSchema = {
  body: z
    .object({
      name: z.string().trim().min(1).max(100).optional(),
      shortName: z
        .string()
        .trim()
        .toLowerCase()
        .min(2, 'Short name must be at least 2 characters')
        .max(60, 'Short name cannot exceed 60 characters')
        .regex(
          /^[a-z0-9_-]+$/,
          'Short name may only contain letters, numbers, dashes, and underscores'
        )
        .optional(),
      website: safeOptionalWebsite.optional(),
      description: z.string().trim().max(500).optional(),
      visibility: z.enum(['private', 'public']).optional(),
      settings: z
        .object({
          aiEnabled: z.boolean().optional(),
          membershipRestriction: z.enum(['any', 'domain']).optional(),
          allowedDomain: z.string().trim().toLowerCase().max(120).optional(),
          boardCreationRestriction: z.enum(['any_member', 'admin_only']).optional(),
          boardDeletionRestriction: z.enum(['any_member', 'admin_only']).optional(),
          guestSharingRestriction: z.enum(['any', 'admin_only']).optional(),
        })
        .optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided to update',
    }),
};

const inviteMemberSchema = {
  body: z.object({
    email: z.string().trim().toLowerCase().email('Please provide a valid email address'),
    role: z.enum(['admin', 'normal']).default('normal'),
    boardId: z.string().trim().optional(),
  }),
};

const updateRoleSchema = {
  body: z.object({
    role: z.enum(['admin', 'normal']),
  }),
};

router.use(requireAuth);

router.get('/', listWorkspaces);
router.post('/', validate(createWorkspaceSchema), createWorkspace);
router.get('/:id', getWorkspaceById);
router.patch('/:id', validate(updateWorkspaceSchema), updateWorkspace);
router.post('/:id/members', validate(inviteMemberSchema), inviteWorkspaceMember);
router.patch('/:id/members/:userId', validate(updateRoleSchema), updateWorkspaceMemberRole);
router.delete('/:id/members/:userId', removeWorkspaceMember);

export default router;
