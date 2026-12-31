import mongoose from 'mongoose';

const responseHistoryEntrySchema = new mongoose.Schema(
  {
    action: { type: String, required: true, trim: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    actorName: { type: String, default: 'System' },
    note: { type: String, default: '', maxlength: 1000 },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const securityIncidentSchema = new mongoose.Schema(
  {
    incidentId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    severity: {
      type: String,
      enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'],
      required: true,
      index: true,
    },
    category: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    description: {
      type: String,
      default: '',
      maxlength: 2000,
    },
    affectedUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    affectedResource: {
      type: String,
      default: '',
      maxlength: 300,
    },
    signals: {
      type: [String],
      default: [],
    },
    riskScore: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    status: {
      type: String,
      enum: ['open', 'investigating', 'contained', 'resolved', 'false_positive'],
      default: 'open',
      index: true,
    },
    ipMasked: {
      type: String,
      default: '',
    },
    requestId: {
      type: String,
      default: '',
    },
    responseHistory: {
      type: [responseHistoryEntrySchema],
      default: [],
    },
    detectedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

securityIncidentSchema.index({ status: 1, severity: 1, detectedAt: -1 });

const SecurityIncident = mongoose.model('SecurityIncident', securityIncidentSchema);

export default SecurityIncident;
