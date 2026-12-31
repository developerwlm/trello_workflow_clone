import mongoose from 'mongoose';
import AutomationLog from '../models/AutomationLog.js';
import AutomationRule from '../models/AutomationRule.js';
import AppError from '../utils/AppError.js';
import logActivity from '../utils/activityLogger.js';
import asyncHandler from '../utils/asyncHandler.js';
import {
  executeAutomationRuleNow,
  generateAutomationReport,
} from '../utils/automationRunner.js';

export const getBoardAutomations = asyncHandler(async (req, res) => {
  const boardId = req.board._id;

  const [rules, logs] = await Promise.all([
    AutomationRule.find({ board: boardId }).sort({ createdAt: -1 }),
    AutomationLog.find({ board: boardId }).sort({ executedAt: -1 }).limit(100),
  ]);

  res.status(200).json({
    success: true,
    rules,
    logs,
  });
});

export const createAutomationRule = asyncHandler(async (req, res) => {
  const boardId = req.board._id;
  const {
    name,
    category = 'rule',
    enabled = true,
    trigger,
    actions,
  } = req.body;

  const rule = await AutomationRule.create({
    board: boardId,
    category,
    name,
    enabled,
    trigger,
    actions,
    createdBy: req.user._id,
  });

  await logActivity({
    board: boardId,
    actor: req.user._id,
    type: 'automation.created',
    message: `${req.user.name} created automation rule "${name}"`,
    meta: { ruleId: rule._id, category },
  });

  res.status(201).json({
    success: true,
    rule,
  });
});

export const updateAutomationRule = asyncHandler(async (req, res) => {
  const rule = req.automationRule;
  const { name, category, enabled, trigger, actions } = req.body;

  if (typeof name === 'string') rule.name = name;
  if (typeof category === 'string') rule.category = category;
  if (typeof enabled === 'boolean') rule.enabled = enabled;
  if (trigger) rule.trigger = trigger;
  if (Array.isArray(actions)) rule.actions = actions;

  await rule.save();

  res.status(200).json({
    success: true,
    rule,
  });
});

export const runAutomationRuleNow = asyncHandler(async (req, res) => {
  const rule = req.automationRule;
  const board = req.board;
  const { cardId = null } = req.body || {};

  if (cardId && !mongoose.Types.ObjectId.isValid(cardId)) {
    throw new AppError('Invalid card identifier', 400);
  }

  const result = await executeAutomationRuleNow({
    rule,
    board,
    actorId: req.user._id,
    targetCardId: cardId,
  });

  res.status(200).json({
    success: true,
    rule,
    logs: result.logs,
    updatedCards: result.updatedCards,
    createdCards: result.createdCards,
  });
});

export const generateBoardAutomationReport = asyncHandler(async (req, res) => {
  const { type = 'snapshot' } = req.body || {};
  const report = await generateAutomationReport({
    board: req.board,
    userId: req.user._id,
    type,
  });

  res.status(200).json({
    success: true,
    report,
  });
});

export const deleteAutomationRule = asyncHandler(async (req, res) => {
  const rule = req.automationRule;
  await AutomationRule.deleteOne({ _id: rule._id });

  await logActivity({
    board: rule.board,
    actor: req.user._id,
    type: 'automation.deleted',
    message: `${req.user.name} deleted automation rule "${rule.name}"`,
  });

  res.status(200).json({
    success: true,
    message: 'Automation rule deleted',
  });
});
