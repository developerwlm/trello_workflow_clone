import Comment from '../models/Comment.js';
import AppError from '../utils/AppError.js';
import asyncHandler from '../utils/asyncHandler.js';

export const getCardComments = asyncHandler(async (req, res) => {
  const comments = await Comment.find({ card: req.card._id })
    .populate('author', 'name email avatarUrl')
    .sort({ createdAt: -1 });

  res.status(200).json({
    success: true,
    comments,
  });
});

export const createComment = asyncHandler(async (req, res) => {
  const { text } = req.body;

  const comment = await Comment.create({
    card: req.card._id,
    board: req.card.board,
    author: req.user._id,
    text,
  });

  const populated = await Comment.findById(comment._id).populate(
    'author',
    'name email avatarUrl'
  );

  res.status(201).json({
    success: true,
    comment: populated,
  });
});

export const updateComment = asyncHandler(async (req, res) => {
  const comment = req.comment;
  if (comment.author.toString() !== req.user._id.toString()) {
    throw new AppError('Only the comment author can edit this comment', 403);
  }

  comment.text = req.body.text;
  await comment.save();

  const populated = await Comment.findById(comment._id).populate(
    'author',
    'name email avatarUrl'
  );

  res.status(200).json({
    success: true,
    comment: populated,
  });
});

export const deleteComment = asyncHandler(async (req, res) => {
  const comment = req.comment;
  const isAuthor = comment.author.toString() === req.user._id.toString();
  const isBoardOwner = req.boardRole === 'owner';

  if (!isAuthor && !isBoardOwner) {
    throw new AppError('Only the comment author or a board owner can delete this comment', 403);
  }

  await Comment.deleteOne({ _id: comment._id });

  res.status(200).json({
    success: true,
    message: 'Comment deleted',
  });
});
