const mongoose = require('mongoose');

const TENANT_ROLES = Object.freeze(['member', 'billing_viewer', 'org_admin']);
const TENANT_ROLE_HIERARCHY = Object.freeze({
  member: 0,
  billing_viewer: 1,
  org_admin: 2
});

const organizationMemberSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    role: {
      type: String,
      enum: TENANT_ROLES,
      default: 'member'
    },
    joinedAt: {
      type: Date,
      default: Date.now
    }
  },
  { _id: false }
);

const organizationSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Organization name is required'],
      trim: true,
      minlength: [2, 'Organization name must be at least 2 characters'],
      maxlength: [80, 'Organization name cannot exceed 80 characters']
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true
    },
    billingEmail: {
      type: String,
      required: [true, 'Billing email is required'],
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid billing email']
    },
    currency: {
      type: String,
      default: 'USD',
      uppercase: true,
      trim: true,
      minlength: 3,
      maxlength: 3
    },
    taxRateBps: {
      type: Number,
      default: 1000,
      min: 0,
      max: 5000
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    members: {
      type: [organizationMemberSchema],
      default: []
    },
    paymentProfile: {
      provider: { type: String, default: 'stripe_sim' },
      customerRef: { type: String, default: null },
      last4: { type: String, default: '4242' },
      brand: { type: String, default: 'visa' }
    },
    isActive: {
      type: Boolean,
      default: true
    }
  },
  {
    timestamps: true
  }
);

organizationSchema.index({ 'members.userId': 1 });

organizationSchema.methods.getMemberRole = function (userId) {
  if (!userId) return null;
  const targetId = userId.toString();
  if (this.ownerId && this.ownerId.toString() === targetId) {
    return 'org_admin';
  }
  const found = (this.members || []).find((m) => m.userId && m.userId.toString() === targetId);
  return found ? found.role : null;
};

organizationSchema.methods.hasMinTenantRole = function (userId, minRole = 'member') {
  const role = this.getMemberRole(userId);
  if (!role) return false;
  return (TENANT_ROLE_HIERARCHY[role] ?? -1) >= (TENANT_ROLE_HIERARCHY[minRole] ?? 0);
};

const Organization = mongoose.model('Organization', organizationSchema);

module.exports = Organization;
module.exports.TENANT_ROLES = TENANT_ROLES;
module.exports.TENANT_ROLE_HIERARCHY = TENANT_ROLE_HIERARCHY;
