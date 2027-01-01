const mongoose = require('mongoose');

const AUDIT_ACTIONS = Object.freeze([
  'upload_completed',
  'downloaded',
  'presigned_downloaded',
  'acl_updated',
  'share_created',
  'share_revoked',
  'deleted'
]);

const accessAuditSchema = new mongoose.Schema(
  {
    fileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FileObject',
      required: true,
      index: true
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    shareLinkId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ShareLink',
      default: null
    },
    action: {
      type: String,
      enum: AUDIT_ACTIONS,
      required: true,
      index: true
    },
    bytesServed: {
      type: Number,
      default: 0
    },
    status: {
      type: String,
      enum: ['success', 'denied', 'failed'],
      default: 'success'
    },
    note: {
      type: String,
      default: ''
    }
  },
  {
    timestamps: true
  }
);

accessAuditSchema.index({ fileId: 1, createdAt: -1 });

const AccessAudit = mongoose.model('AccessAudit', accessAuditSchema);

module.exports = AccessAudit;
module.exports.AUDIT_ACTIONS = AUDIT_ACTIONS;
