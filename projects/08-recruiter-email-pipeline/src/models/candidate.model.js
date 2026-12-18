const mongoose = require('mongoose');

const PIPELINE_STAGES = Object.freeze([
  'applied',
  'screening',
  'interview',
  'offer',
  'hired',
  'rejected',
  'withdrawn'
]);

/**
 * Finite state machine governing allowed candidate stage progressions.
 */
const STAGE_TRANSITIONS = Object.freeze({
  applied: Object.freeze(['screening', 'interview', 'rejected', 'withdrawn']),
  screening: Object.freeze(['interview', 'offer', 'rejected', 'withdrawn']),
  interview: Object.freeze(['offer', 'rejected', 'withdrawn']),
  offer: Object.freeze(['hired', 'rejected', 'withdrawn']),
  hired: Object.freeze([]),
  rejected: Object.freeze([]),
  withdrawn: Object.freeze([])
});

const stageHistorySchema = new mongoose.Schema(
  {
    stage: { type: String, enum: PIPELINE_STAGES, required: true },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    note: { type: String, trim: true, default: '' },
    changedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

/**
 * Candidate Schema tracking recruitment pipeline stage, history, and recruiter assignment.
 */
const candidateSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Candidate name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: 80
    },
    email: {
      type: String,
      required: [true, 'Candidate email is required'],
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email address']
    },
    phone: {
      type: String,
      trim: true,
      default: ''
    },
    roleTitle: {
      type: String,
      required: [true, 'Applied role title is required'],
      trim: true,
      maxlength: 120
    },
    department: {
      type: String,
      trim: true,
      default: 'Engineering'
    },
    source: {
      type: String,
      trim: true,
      default: 'direct'
    },
    resumeUrl: {
      type: String,
      trim: true,
      default: ''
    },
    stage: {
      type: String,
      enum: PIPELINE_STAGES,
      default: 'applied'
    },
    recruiter: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    stageHistory: {
      type: [stageHistorySchema],
      default: []
    },
    lastContactedAt: {
      type: Date,
      default: null
    },
    isArchived: {
      type: Boolean,
      default: false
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

candidateSchema.index({ email: 1, roleTitle: 1 }, { unique: true });
candidateSchema.index({ stage: 1, createdAt: -1 });
candidateSchema.index({ recruiter: 1, stage: 1 });

candidateSchema.pre('validate', function () {
  if (this.isNew && (!this.stageHistory || this.stageHistory.length === 0)) {
    this.stageHistory = [
      {
        stage: this.stage,
        changedBy: this.recruiter,
        note: 'Candidate added to pipeline'
      }
    ];
  }
});

candidateSchema.methods.canTransitionTo = function (nextStage) {
  const allowed = STAGE_TRANSITIONS[this.stage] || [];
  return allowed.includes(nextStage);
};

candidateSchema.methods.transitionStage = function (nextStage, changedBy = null, note = '') {
  if (!this.canTransitionTo(nextStage)) {
    throw new Error(`Invalid candidate stage transition from "${this.stage}" to "${nextStage}"`);
  }

  this.stage = nextStage;
  this.stageHistory.push({
    stage: nextStage,
    changedBy,
    note: note || `Moved to ${nextStage}`,
    changedAt: new Date()
  });

  return this;
};

const Candidate = mongoose.model('Candidate', candidateSchema);

module.exports = Candidate;
module.exports.PIPELINE_STAGES = PIPELINE_STAGES;
module.exports.STAGE_TRANSITIONS = STAGE_TRANSITIONS;
