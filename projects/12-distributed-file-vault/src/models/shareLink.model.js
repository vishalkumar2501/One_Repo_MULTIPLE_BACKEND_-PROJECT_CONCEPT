const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const shareLinkSchema = new mongoose.Schema(
  {
    tokenId: {
      type: String,
      required: true,
      unique: true,
      index: true
    },
    fileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FileObject',
      required: true,
      index: true
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    signedToken: {
      type: String,
      required: true
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true
    },
    maxDownloads: {
      type: Number,
      default: null,
      min: 1
    },
    downloadCount: {
      type: Number,
      default: 0
    },
    passwordHash: {
      type: String,
      default: null,
      select: false
    },
    hasPassword: {
      type: Boolean,
      default: false
    },
    isRevoked: {
      type: Boolean,
      default: false,
      index: true
    },
    revokedAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.passwordHash;
        delete ret.__v;
        return ret;
      }
    }
  }
);

shareLinkSchema.methods.setPassword = async function (plainPassword) {
  if (!plainPassword) {
    this.passwordHash = null;
    this.hasPassword = false;
    return;
  }
  const salt = await bcrypt.genSalt(10);
  this.passwordHash = await bcrypt.hash(plainPassword, salt);
  this.hasPassword = true;
};

shareLinkSchema.methods.verifyPassword = async function (candidatePassword) {
  if (!this.hasPassword || !this.passwordHash) return true;
  if (!candidatePassword) return false;
  return bcrypt.compare(candidatePassword, this.passwordHash);
};

const ShareLink = mongoose.model('ShareLink', shareLinkSchema);

module.exports = ShareLink;
