import mongoose from 'mongoose';

const securityAuditLogSchema = new mongoose.Schema(
  {
    eventId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    timestamp: {
      type: Date,
      default: Date.now,
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    userEmailMasked: {
      type: String,
      default: '',
    },
    role: {
      type: String,
      default: 'anonymous',
    },
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      default: null,
      index: true,
    },
    boardId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Board',
      default: null,
      index: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    resourceType: {
      type: String,
      default: 'system',
      trim: true,
    },
    resourceId: {
      type: String,
      default: '',
      trim: true,
    },
    outcome: {
      type: String,
      enum: ['success', 'denied', 'error'],
      required: true,
      index: true,
    },
    riskScore: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    riskLevel: {
      type: String,
      enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'],
      default: 'LOW',
      index: true,
    },
    requestId: {
      type: String,
      default: '',
      index: true,
    },
    ipMasked: {
      type: String,
      default: '',
    },
    userAgent: {
      type: String,
      default: '',
      maxlength: 256,
    },
    details: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    prevHash: {
      type: String,
      required: true,
    },
    entryHash: {
      type: String,
      required: true,
    },
  },
  {
    versionKey: false,
  }
);

securityAuditLogSchema.index({ timestamp: -1, outcome: 1 });
securityAuditLogSchema.index({ userId: 1, timestamp: -1 });
securityAuditLogSchema.index({ action: 1, timestamp: -1 });

// Enforce append-only semantics on SecurityAuditLog records
function blockAuditMutation() {
  throw new Error('SecurityAuditLog records are append-only and cannot be modified or deleted');
}

securityAuditLogSchema.pre('updateOne', blockAuditMutation);
securityAuditLogSchema.pre('updateMany', blockAuditMutation);
securityAuditLogSchema.pre('findOneAndUpdate', blockAuditMutation);
securityAuditLogSchema.pre('deleteOne', blockAuditMutation);
securityAuditLogSchema.pre('deleteMany', blockAuditMutation);
securityAuditLogSchema.pre('findOneAndDelete', blockAuditMutation);

const SecurityAuditLog = mongoose.model('SecurityAuditLog', securityAuditLogSchema);

export default SecurityAuditLog;
