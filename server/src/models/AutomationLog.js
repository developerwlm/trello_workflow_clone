import mongoose from 'mongoose';

const automationLogSchema = new mongoose.Schema(
  {
    board: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Board',
      required: true,
      index: true,
    },
    rule: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AutomationRule',
      required: true,
    },
    ruleName: {
      type: String,
      default: '',
      trim: true,
    },
    card: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Card',
      default: null,
    },
    cardTitle: {
      type: String,
      default: '',
      trim: true,
    },
    status: {
      type: String,
      enum: ['success', 'skipped', 'failed'],
      required: true,
    },
    details: {
      type: String,
      default: '',
      maxlength: 1000,
    },
    executedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

automationLogSchema.index({ board: 1, executedAt: -1 });
automationLogSchema.index({ rule: 1, card: 1 });

const AutomationLog = mongoose.model('AutomationLog', automationLogSchema);

export default AutomationLog;
