const mongoose = require('mongoose');

const WORKSPACE_ROLES = Object.freeze(['viewer', 'editor', 'maintainer', 'owner']);
const WORKSPACE_ROLE_HIERARCHY = Object.freeze({
  viewer: 0,
  editor: 1,
  maintainer: 2,
  owner: 3
});

const workspaceMemberSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    role: {
      type: String,
      enum: WORKSPACE_ROLES,
      default: 'editor'
    },
    joinedAt: {
      type: Date,
      default: Date.now
    }
  },
  { _id: false }
);

const workspaceSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Workspace name is required'],
      trim: true,
      minlength: [2, 'Workspace name must be at least 2 characters'],
      maxlength: [80, 'Workspace name cannot exceed 80 characters']
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true
    },
    keyPrefix: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      minlength: 2,
      maxlength: 8,
      default: 'TASK'
    },
    nextTaskNumber: {
      type: Number,
      default: 1,
      min: 1
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    members: {
      type: [workspaceMemberSchema],
      default: []
    },
    isArchived: {
      type: Boolean,
      default: false
    }
  },
  {
    timestamps: true
  }
);

workspaceSchema.index({ 'members.userId': 1 });

workspaceSchema.methods.getMemberRole = function (userId) {
  if (!userId) return null;
  const target = userId.toString();
  if (this.ownerId && this.ownerId.toString() === target) {
    return 'owner';
  }
  const member = (this.members || []).find((m) => m.userId && m.userId.toString() === target);
  return member ? member.role : null;
};

workspaceSchema.methods.hasMinRole = function (userId, minRole = 'viewer') {
  const role = this.getMemberRole(userId);
  if (!role) return false;
  return (WORKSPACE_ROLE_HIERARCHY[role] ?? -1) >= (WORKSPACE_ROLE_HIERARCHY[minRole] ?? 0);
};

const Workspace = mongoose.model('Workspace', workspaceSchema);

module.exports = Workspace;
module.exports.WORKSPACE_ROLES = WORKSPACE_ROLES;
module.exports.WORKSPACE_ROLE_HIERARCHY = WORKSPACE_ROLE_HIERARCHY;
