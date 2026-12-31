import mongoose from 'mongoose';

const refreshTokenEntrySchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true },
    sessionId: { type: String, default: '' },
    ipMasked: { type: String, default: '' },
    userAgent: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now },
    lastActiveAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true },
  },
  { _id: false }
);

const mfaSchema = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: false },
    secretEncrypted: { type: String, default: '', select: false },
    recoveryCodeHashes: { type: [String], default: [], select: false },
    verifiedAt: { type: Date, default: null },
  },
  { _id: false }
);

const preferencesSchema = new mongoose.Schema(
  {
    emailFrequency: {
      type: String,
      enum: ['never', 'periodically', 'instantly'],
      default: 'periodically',
    },
    emailTypes: {
      comments: { type: Boolean, default: true },
      dueDates: { type: Boolean, default: true },
      removedFromCard: { type: Boolean, default: true },
      attachments: { type: Boolean, default: true },
      cardsCreated: { type: Boolean, default: true },
      cardsMoved: { type: Boolean, default: true },
      cardsArchived: { type: Boolean, default: true },
    },
    suggestionsEnabled: { type: Boolean, default: true },
    colorblindMode: { type: Boolean, default: false },
    keyboardShortcutsEnabled: { type: Boolean, default: true },
    labsEnabled: { type: Boolean, default: false },
    customWidgetCards: { type: Boolean, default: false },
    theme: {
      type: String,
      enum: ['dark', 'light', 'white', 'sandal'],
      default: 'dark',
    },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [1, 'Name cannot be empty'],
      maxlength: [100, 'Name cannot exceed 100 characters'],
    },
    username: {
      type: String,
      unique: true,
      sparse: true,
      lowercase: true,
      trim: true,
      minlength: [3, 'Username must be at least 3 characters'],
      maxlength: [40, 'Username cannot exceed 40 characters'],
      match: [/^[a-z0-9_]+$/, 'Username may only contain letters, numbers, and underscores'],
    },
    bio: {
      type: String,
      trim: true,
      maxlength: [500, 'Bio cannot exceed 500 characters'],
      default: '',
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      select: false,
    },
    googleId: {
      type: String,
      unique: true,
      sparse: true,
    },
    avatarUrl: {
      type: String,
      default: '',
      trim: true,
    },
    preferences: {
      type: preferencesSchema,
      default: () => ({}),
    },
    resetPasswordTokenHash: {
      type: String,
      select: false,
      default: null,
    },
    resetPasswordExpiresAt: {
      type: Date,
      select: false,
      default: null,
    },
    refreshTokenHashes: {
      type: [refreshTokenEntrySchema],
      select: false,
      default: [],
    },
    tokenVersion: {
      type: Number,
      default: 0,
    },
    securityRole: {
      type: String,
      enum: ['user', 'security_admin'],
      default: 'user',
    },
    accountStatus: {
      type: String,
      enum: ['active', 'locked', 'suspended'],
      default: 'active',
    },
    failedLoginAttempts: {
      type: Number,
      default: 0,
      select: false,
    },
    lockUntil: {
      type: Date,
      default: null,
      select: false,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
    lastLoginIpMasked: {
      type: String,
      default: '',
    },
    passwordChangedAt: {
      type: Date,
      default: null,
    },
    encryptionVersion: {
      type: Number,
      default: 1,
    },
    mfa: {
      type: mfaSchema,
      default: () => ({}),
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.passwordHash;
        delete ret.resetPasswordTokenHash;
        delete ret.resetPasswordExpiresAt;
        delete ret.refreshTokenHashes;
        delete ret.tokenVersion;
        delete ret.failedLoginAttempts;
        delete ret.lockUntil;
        delete ret.mfa;
        delete ret.__v;
        return ret;
      },
    },
  }
);

userSchema.methods.toSafeObject = function toSafeObject() {
  return {
    _id: this._id,
    name: this.name,
    username: this.username || '',
    bio: this.bio || '',
    email: this.email,
    avatarUrl: this.avatarUrl,
    hasGoogleLinked: Boolean(this.googleId),
    securityRole: this.securityRole || 'user',
    accountStatus: this.accountStatus || 'active',
    mfaEnabled: Boolean(this.mfa?.enabled),
    lastLoginAt: this.lastLoginAt || null,
    preferences: {
      emailFrequency: this.preferences?.emailFrequency || 'periodically',
      emailTypes: {
        comments: this.preferences?.emailTypes?.comments ?? true,
        dueDates: this.preferences?.emailTypes?.dueDates ?? true,
        removedFromCard: this.preferences?.emailTypes?.removedFromCard ?? true,
        attachments: this.preferences?.emailTypes?.attachments ?? true,
        cardsCreated: this.preferences?.emailTypes?.cardsCreated ?? true,
        cardsMoved: this.preferences?.emailTypes?.cardsMoved ?? true,
        cardsArchived: this.preferences?.emailTypes?.cardsArchived ?? true,
      },
      suggestionsEnabled: this.preferences?.suggestionsEnabled ?? true,
      colorblindMode: this.preferences?.colorblindMode ?? false,
      keyboardShortcutsEnabled: this.preferences?.keyboardShortcutsEnabled ?? true,
      labsEnabled: this.preferences?.labsEnabled ?? false,
      customWidgetCards: this.preferences?.customWidgetCards ?? false,
      theme: this.preferences?.theme || 'dark',
    },
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

const User = mongoose.model('User', userSchema);

export default User;
