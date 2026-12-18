const mongoose = require('mongoose');

const AUDIT_ACTIONS = Object.freeze([
  'created',
  'updated',
  'assigned',
  'returned',
  'maintenance_started',
  'maintenance_completed',
  'retired',
  'lost',
  'disposed',
  'license_assigned',
  'license_revoked'
]);

/**
 * Immutable Audit Log tracking every hardware asset and software license change.
 */
const auditLogSchema = new mongoose.Schema(
  {
    entityType: {
      type: String,
      enum: ['asset', 'license'],
      required: true
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true
    },
    entityTag: {
      type: String,
      required: true,
      uppercase: true,
      trim: true
    },
    action: {
      type: String,
      enum: AUDIT_ACTIONS,
      required: true
    },
    previousStatus: {
      type: String,
      default: ''
    },
    newStatus: {
      type: String,
      default: ''
    },
    targetUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 300,
      default: ''
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.__v;
        return ret;
      }
    }
  }
);

auditLogSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });
auditLogSchema.index({ entityTag: 1, createdAt: -1 });
auditLogSchema.index({ targetUser: 1, createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });

auditLogSchema.statics.record = async function (payload, session = null) {
  const options = session ? { session } : {};
  const docs = await this.create([payload], options);
  return docs[0];
};

const AuditLog = mongoose.model('AuditLog', auditLogSchema);

module.exports = AuditLog;
module.exports.AUDIT_ACTIONS = AUDIT_ACTIONS;
