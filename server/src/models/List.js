import mongoose from 'mongoose';

export const LIST_COLORS = [
  'default',
  'yellow',
  'green',
  'blue',
  'purple',
  'orange',
  'red',
  'teal',
  'gray',
];

const listSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'List title is required'],
      trim: true,
      minlength: [1, 'List title cannot be empty'],
      maxlength: [120, 'List title cannot exceed 120 characters'],
    },
    board: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Board',
      required: true,
      index: true,
    },
    position: {
      type: Number,
      required: true,
      default: 1000,
    },
    color: {
      type: String,
      enum: LIST_COLORS,
      default: 'default',
    },
    isArchived: {
      type: Boolean,
      default: false,
    },
    isCollapsed: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

listSchema.index({ board: 1, isArchived: 1, position: 1 });

const List = mongoose.model('List', listSchema);

export default List;
