const mongoose = require('mongoose');
const crypto = require('crypto');

const ACL_PERMISSIONS = Object.freeze(['read', 'write', 'admin']);
const ACL_HIERARCHY = Object.freeze({
  read: 0,
  write: 1,
  admin: 2
});
const VISIBILITY_TYPES = Object.freeze(['private', 'shared', 'public']);

const aclEntrySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    permission: {
      type: String,
      enum: ACL_PERMISSIONS,
      default: 'read'
    },
    grantedAt: {
      type: Date,
      default: Date.now
    }
  },
  { _id: false }
);

const fileObjectSchema = new mongoose.Schema(
  {
    fileKey: {
      type: String,
      required: true,
      unique: true,
      default: () => `vault_${crypto.randomBytes(8).toString('hex')}`
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    originalName: {
      type: String,
      required: [true, 'Original file name is required'],
      trim: true,
      maxlength: 200
    },
    mimeType: {
      type: String,
      default: 'application/octet-stream',
      trim: true
    },
    sizeBytes: {
      type: Number,
      required: true,
      min: 0
    },
    contentHash: {
      type: String,
      required: true,
      index: true
    },
    deduplicated: {
      type: Boolean,
      default: false
    },
    version: {
      type: Number,
      default: 1,
      min: 1
    },
    visibility: {
      type: String,
      enum: VISIBILITY_TYPES,
      default: 'private',
      index: true
    },
    acl: {
      type: [aclEntrySchema],
      default: []
    },
    tags: {
      type: [String],
      default: []
    },
    downloadCount: {
      type: Number,
      default: 0
    },
    isDeleted: {
      type: Boolean,
      default: false,
      index: true
    },
    deletedAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

fileObjectSchema.index({ ownerId: 1, isDeleted: 1, createdAt: -1 });
fileObjectSchema.index({ 'acl.userId': 1 });

fileObjectSchema.methods.getUserPermission = function (userId) {
  if (!userId) {
    return this.visibility === 'public' ? 'read' : null;
  }
  const target = userId.toString();
  if (this.ownerId && this.ownerId.toString() === target) {
    return 'admin';
  }
  const entry = (this.acl || []).find((a) => a.userId && a.userId.toString() === target);
  if (entry) return entry.permission;
  return this.visibility === 'public' ? 'read' : null;
};

fileObjectSchema.methods.hasPermission = function (userId, minPermission = 'read', userRole = null) {
  if (userRole === 'admin') return true;
  const perm = this.getUserPermission(userId);
  if (!perm) return false;
  return (ACL_HIERARCHY[perm] ?? -1) >= (ACL_HIERARCHY[minPermission] ?? 0);
};

const FileObject = mongoose.model('FileObject', fileObjectSchema);

module.exports = FileObject;
module.exports.ACL_PERMISSIONS = ACL_PERMISSIONS;
module.exports.ACL_HIERARCHY = ACL_HIERARCHY;
module.exports.VISIBILITY_TYPES = VISIBILITY_TYPES;
