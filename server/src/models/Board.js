import mongoose from 'mongoose';

export const BOARD_BACKGROUND_PRESETS = [
  'linear-gradient(135deg, #0079BF 0%, #0C3953 100%)',
  'linear-gradient(135deg, #4B3167 0%, #8F3F7B 55%, #B26191 100%)',
  'linear-gradient(135deg, #0065FF 0%, #0079BF 100%)',
  'linear-gradient(135deg, #1F845A 0%, #0C3953 100%)',
  'linear-gradient(135deg, #89609E 0%, #4B2A63 100%)',
  'linear-gradient(135deg, #CD5A91 0%, #7F265B 100%)',
  'linear-gradient(135deg, #FFFFFF 0%, #F1F5F9 100%)',
  'linear-gradient(135deg, #FAF3E8 0%, #EBD7BC 100%)',
  '#0079BF',
  '#519839',
  '#B04632',
  '#89609E',
  '#FFFFFF',
  '#EFE0C9',
];

export const DEFAULT_BOARD_LABELS = [
  { color: 'green', name: '' },
  { color: 'yellow', name: '' },
  { color: 'orange', name: '' },
  { color: 'red', name: '' },
  { color: 'purple', name: '' },
  { color: 'blue', name: '' },
];

const boardMemberSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    role: {
      type: String,
      enum: ['owner', 'member'],
      default: 'member',
      required: true,
    },
    joinedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const lastViewedSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    viewedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const boardLabelDefSchema = new mongoose.Schema(
  {
    color: {
      type: String,
      enum: ['green', 'yellow', 'orange', 'red', 'purple', 'blue'],
      required: true,
    },
    name: {
      type: String,
      trim: true,
      maxlength: 40,
      default: '',
    },
  },
  { _id: true }
);

const boardSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Board title is required'],
      trim: true,
      minlength: [1, 'Board title cannot be empty'],
      maxlength: [120, 'Board title cannot exceed 120 characters'],
    },
    background: {
      type: String,
      default: BOARD_BACKGROUND_PRESETS[0],
      trim: true,
      maxlength: 300,
    },
    visibility: {
      type: String,
      enum: ['private', 'workspace', 'public'],
      default: 'workspace',
    },
    workspace: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      default: null,
      index: true,
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    members: {
      type: [boardMemberSchema],
      default: [],
    },
    starredBy: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },
    isArchived: {
      type: Boolean,
      default: false,
    },
    lastViewedBy: {
      type: [lastViewedSchema],
      default: [],
    },
    labels: {
      type: [boardLabelDefSchema],
      default: () => DEFAULT_BOARD_LABELS.map((l) => ({ ...l })),
    },
  },
  {
    timestamps: true,
  }
);

boardSchema.index({ 'members.user': 1, isArchived: 1 });
boardSchema.index({ isArchived: 1 });

const Board = mongoose.model('Board', boardSchema);

export default Board;
