import mongoose from 'mongoose';

export const LABEL_COLORS = ['green', 'yellow', 'orange', 'red', 'purple', 'blue'];

const cardLabelSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      trim: true,
      maxlength: 40,
      default: '',
    },
    color: {
      type: String,
      enum: LABEL_COLORS,
      required: true,
    },
  },
  { _id: false }
);

const checklistItemSchema = new mongoose.Schema(
  {
    text: {
      type: String,
      required: [true, 'Checklist item text is required'],
      trim: true,
      minlength: 1,
      maxlength: 500,
    },
    completed: {
      type: Boolean,
      default: false,
    },
  },
  { _id: true }
);

const checklistSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Checklist title is required'],
      trim: true,
      minlength: 1,
      maxlength: 120,
    },
    items: {
      type: [checklistItemSchema],
      default: [],
    },
  },
  { _id: false }
);

const attachmentSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      trim: true,
      maxlength: 200,
      default: '',
    },
    url: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2048,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const cardSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Card title is required'],
      trim: true,
      minlength: [1, 'Card title cannot be empty'],
      maxlength: [1000, 'Card title cannot exceed 1000 characters'],
    },
    description: {
      type: String,
      default: '',
      maxlength: [20000, 'Description cannot exceed 20000 characters'],
    },
    board: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Board',
      required: true,
      index: true,
    },
    list: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'List',
      required: true,
      index: true,
    },
    position: {
      type: Number,
      required: true,
      default: 1000,
    },
    labels: {
      type: [cardLabelSchema],
      default: [],
    },
    coverColor: {
      type: String,
      enum: [...LABEL_COLORS, null],
      default: null,
    },
    members: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },
    dueDate: {
      type: Date,
      default: null,
    },
    dueReminder: {
      type: String,
      trim: true,
      maxlength: 60,
      default: '1 Day before',
    },
    isCompleted: {
      type: Boolean,
      default: false,
    },
    checklist: {
      type: checklistSchema,
      default: null,
    },
    attachments: {
      type: [attachmentSchema],
      default: [],
    },
    isArchived: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

cardSchema.index({ list: 1, isArchived: 1, position: 1 });
cardSchema.index({ board: 1, dueDate: 1 });
cardSchema.index({ board: 1, isArchived: 1, position: 1 });

const Card = mongoose.model('Card', cardSchema);

export default Card;
