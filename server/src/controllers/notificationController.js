import mongoose from 'mongoose';
import Notification from '../models/Notification.js';
import AppError from '../utils/AppError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { syncDueNotificationsForUser } from '../utils/notificationService.js';

export const getNotifications = asyncHandler(async (req, res) => {
  await syncDueNotificationsForUser(req.user._id);

  const unreadOnly = req.query.unreadOnly === 'true';
  const filter = { recipient: req.user._id };
  if (unreadOnly) {
    filter.isRead = false;
  }

  const [notifications, unreadCount] = await Promise.all([
    Notification.find(filter)
      .populate('actor', 'name email avatarUrl')
      .populate('board', 'title')
      .populate('card', 'title')
      .sort({ createdAt: -1 })
      .limit(50),
    Notification.countDocuments({ recipient: req.user._id, isRead: false }),
  ]);

  res.status(200).json({
    success: true,
    notifications,
    unreadCount,
  });
});

export const markNotificationRead = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid notification identifier', 400);
  }

  const notification = await Notification.findById(id);
  if (!notification) {
    throw new AppError('Notification not found', 404);
  }

  if (notification.recipient.toString() !== req.user._id.toString()) {
    throw new AppError('Access denied', 403);
  }

  notification.isRead = true;
  await notification.save();

  res.status(200).json({
    success: true,
    notification,
  });
});

export const markAllNotificationsRead = asyncHandler(async (req, res) => {
  await Notification.updateMany(
    { recipient: req.user._id, isRead: false },
    { $set: { isRead: true } }
  );

  res.status(200).json({
    success: true,
    message: 'All notifications marked as read',
  });
});
