const mongoose = require('mongoose');

const SESSION_STATUSES = Object.freeze(['initiated', 'uploading', 'completed', 'aborted', 'expired']);

const uploadedPartSchema = new mongoose.Schema(
  {
    partNumber: { type: Number, required: true, min: 1 },
    sizeBytes: { type: Number, required: true, min: 0 },
    sha256: { type: String, required: true },
    uploadedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const uploadSessionSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    fileName: {
      type: String,
      required: [true, 'File name is required'],
      trim: true,
      maxlength: 200
    },
    mimeType: {
      type: String,
      default: 'application/octet-stream',
      trim: true
    },
    totalSizeBytes: {
      type: Number,
      required: true,
      min: 0
    },
    totalChunks: {
      type: Number,
      required: true,
      min: 1,
      max: 1000
    },
    expectedSha256: {
      type: String,
      lowercase: true,
      trim: true,
      default: null
    },
    visibility: {
      type: String,
      enum: ['private', 'shared', 'public'],
      default: 'private'
    },
    tags: {
      type: [String],
      default: []
    },
    status: {
      type: String,
      enum: SESSION_STATUSES,
      default: 'initiated',
      index: true
    },
    uploadedParts: {
      type: [uploadedPartSchema],
      default: []
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true
    },
    completedFileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FileObject',
      default: null
    }
  },
  {
    timestamps: true
  }
);

const UploadSession = mongoose.model('UploadSession', uploadSessionSchema);

module.exports = UploadSession;
module.exports.SESSION_STATUSES = SESSION_STATUSES;
