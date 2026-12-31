import mongoose from 'mongoose';

const workspaceMemberSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    role: {
      type: String,
      enum: ['admin', 'normal'],
      default: 'normal',
      required: true,
    },
    joinedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const workspaceSettingsSchema = new mongoose.Schema(
  {
    aiEnabled: { type: Boolean, default: true },
    membershipRestriction: {
      type: String,
      enum: ['any', 'domain'],
      default: 'any',
    },
    allowedDomain: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 120,
      default: '',
    },
    boardCreationRestriction: {
      type: String,
      enum: ['any_member', 'admin_only'],
      default: 'any_member',
    },
    boardDeletionRestriction: {
      type: String,
      enum: ['any_member', 'admin_only'],
      default: 'any_member',
    },
    guestSharingRestriction: {
      type: String,
      enum: ['any', 'admin_only'],
      default: 'any',
    },
  },
  { _id: false }
);

const workspaceSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Workspace name is required'],
      trim: true,
      minlength: [1, 'Workspace name cannot be empty'],
      maxlength: [100, 'Workspace name cannot exceed 100 characters'],
      default: 'TaskBoard Workspace',
    },
    shortName: {
      type: String,
      unique: true,
      sparse: true,
      lowercase: true,
      trim: true,
      minlength: [2, 'Short name must be at least 2 characters'],
      maxlength: [60, 'Short name cannot exceed 60 characters'],
      match: [/^[a-z0-9_-]+$/, 'Short name may only contain letters, numbers, dashes, and underscores'],
    },
    website: {
      type: String,
      trim: true,
      maxlength: [300, 'Website URL cannot exceed 300 characters'],
      default: '',
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, 'Description cannot exceed 500 characters'],
      default: '',
    },
    visibility: {
      type: String,
      enum: ['private', 'public'],
      default: 'private',
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    members: {
      type: [workspaceMemberSchema],
      default: [],
    },
    settings: {
      type: workspaceSettingsSchema,
      default: () => ({}),
    },
  },
  {
    timestamps: true,
  }
);

workspaceSchema.index({ 'members.user': 1 });

const Workspace = mongoose.model('Workspace', workspaceSchema);

export default Workspace;
