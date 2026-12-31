import mongoose from 'mongoose';
import {
  ALLOWED_DOCUMENT_TYPES,
  DOCUMENT_ACCESS_POLICIES,
  DOCUMENT_STATUSES,
} from '../security/policies/documentPolicy.js';

const documentVersionEntrySchema = new mongoose.Schema(
  {
    version: { type: Number, required: true },
    storageKey: { type: String, required: true },
    keyVersion: { type: String, required: true },
    ivHex: { type: String, required: true },
    authTagHex: { type: String, required: true },
    integrityHash: { type: String, required: true },
    fileSize: { type: Number, required: true },
    originalFilename: { type: String, required: true },
    replacedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    replacedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const securityDocumentSchema = new mongoose.Schema(
  {
    documentId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    workspace: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      default: null,
      index: true,
    },
    board: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Board',
      required: true,
      index: true,
    },
    card: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Card',
      required: true,
      index: true,
    },
    documentType: {
      type: String,
      enum: ALLOWED_DOCUMENT_TYPES,
      default: 'attachment_pdf',
    },
    originalFilename: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    storageKey: {
      type: String,
      required: true,
      select: false,
    },
    mimeType: {
      type: String,
      required: true,
      default: 'application/pdf',
    },
    fileSize: {
      type: Number,
      required: true,
      min: 1,
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    uploadedAt: {
      type: Date,
      default: Date.now,
    },
    encryptionVersion: {
      type: String,
      required: true,
      default: 'aes-256-gcm-v1',
    },
    keyVersion: {
      type: String,
      required: true,
      default: 'v1',
    },
    ivHex: {
      type: String,
      required: true,
      select: false,
    },
    authTagHex: {
      type: String,
      required: true,
      select: false,
    },
    integrityHash: {
      type: String,
      required: true,
    },
    documentVersion: {
      type: Number,
      default: 1,
      min: 1,
    },
    previousVersions: {
      type: [documentVersionEntrySchema],
      select: false,
      default: [],
    },
    status: {
      type: String,
      enum: DOCUMENT_STATUSES,
      default: 'pending_verification',
      index: true,
    },
    quarantineReason: {
      type: String,
      default: '',
      maxlength: 500,
    },
    suspiciousSignals: {
      type: [String],
      default: [],
    },
    accessPolicy: {
      type: String,
      enum: DOCUMENT_ACCESS_POLICIES,
      default: 'board_member',
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    lastIntegrityCheckAt: {
      type: Date,
      default: null,
    },
    lastIntegrityValid: {
      type: Boolean,
      default: null,
    },
    downloadCount: {
      type: Number,
      default: 0,
    },
    lastAccessedAt: {
      type: Date,
      default: null,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.storageKey;
        delete ret.ivHex;
        delete ret.authTagHex;
        delete ret.previousVersions;
        delete ret.__v;
        return ret;
      },
    },
  }
);

securityDocumentSchema.index({ board: 1, card: 1, status: 1 });
securityDocumentSchema.index({ status: 1, uploadedAt: -1 });

securityDocumentSchema.methods.toSafeMetadata = function toSafeMetadata() {
  return {
    documentId: this.documentId,
    workspace: this.workspace,
    board: this.board,
    card: this.card,
    documentType: this.documentType,
    originalFilename: this.originalFilename,
    mimeType: this.mimeType,
    fileSize: this.fileSize,
    uploadedBy: this.uploadedBy,
    uploadedAt: this.uploadedAt,
    encryptionVersion: this.encryptionVersion,
    keyVersion: this.keyVersion,
    integrityHash: this.integrityHash,
    documentVersion: this.documentVersion,
    status: this.status,
    quarantineReason: this.quarantineReason || '',
    suspiciousSignals: this.suspiciousSignals || [],
    accessPolicy: this.accessPolicy,
    verifiedAt: this.verifiedAt,
    lastIntegrityCheckAt: this.lastIntegrityCheckAt,
    lastIntegrityValid: this.lastIntegrityValid,
    downloadCount: this.downloadCount || 0,
    lastAccessedAt: this.lastAccessedAt,
  };
};

const SecurityDocument = mongoose.model('SecurityDocument', securityDocumentSchema);

export default SecurityDocument;
