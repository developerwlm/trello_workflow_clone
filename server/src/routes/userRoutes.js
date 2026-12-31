import { Router } from 'express';
import { z } from 'zod';
import {
  exportPersonalData,
  getMyActivity,
  getMyApplications,
  getMyAssignedCards,
  getMySessions,
  revokeApplicationRule,
  revokeOtherSessions,
  updateMyPreferences,
  updateMyProfile,
} from '../controllers/userController.js';
import requireAuth from '../middleware/auth.js';
import validate from '../middleware/validate.js';

const router = Router();

const updateProfileSchema = {
  body: z
    .object({
      name: z
        .string()
        .trim()
        .min(1, 'Name cannot be empty')
        .max(100, 'Name must be 100 characters or fewer')
        .optional(),
      username: z
        .string()
        .trim()
        .toLowerCase()
        .min(3, 'Username must be at least 3 characters')
        .max(40, 'Username must be 40 characters or fewer')
        .regex(
          /^[a-z0-9_]+$/,
          'Username may only contain lowercase letters, numbers, and underscores'
        )
        .optional(),
      bio: z.string().trim().max(500, 'Bio must be 500 characters or fewer').optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one profile field is required',
    }),
};

const updatePreferencesSchema = {
  body: z
    .object({
      emailFrequency: z.enum(['never', 'periodically', 'instantly']).optional(),
      emailTypes: z
        .object({
          comments: z.boolean().optional(),
          dueDates: z.boolean().optional(),
          removedFromCard: z.boolean().optional(),
          attachments: z.boolean().optional(),
          cardsCreated: z.boolean().optional(),
          cardsMoved: z.boolean().optional(),
          cardsArchived: z.boolean().optional(),
        })
        .optional(),
      suggestionsEnabled: z.boolean().optional(),
      colorblindMode: z.boolean().optional(),
      keyboardShortcutsEnabled: z.boolean().optional(),
      labsEnabled: z.boolean().optional(),
      customWidgetCards: z.boolean().optional(),
      theme: z.enum(['dark', 'light', 'white', 'sandal']).optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one preference must be provided',
    }),
};

router.use(requireAuth);

router.patch('/me/profile', validate(updateProfileSchema), updateMyProfile);
router.patch('/me/preferences', validate(updatePreferencesSchema), updateMyPreferences);
router.get('/me/activity', getMyActivity);
router.get('/me/cards', getMyAssignedCards);
router.get('/me/sessions', getMySessions);
router.post('/me/sessions/revoke-others', revokeOtherSessions);
router.get('/me/export', exportPersonalData);
router.get('/me/applications', getMyApplications);
router.patch('/me/applications/:ruleId/revoke', revokeApplicationRule);

export default router;
