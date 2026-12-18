const mongoose = require('mongoose');
const { extractVariables } = require('../utils/templateEngine');

const STAGE_TRIGGERS = Object.freeze([
  'applied',
  'screening',
  'interview',
  'offer',
  'hired',
  'rejected',
  'manual'
]);

/**
 * EmailTemplate Schema supporting Mustache-style placeholders and stage-based auto-triggers.
 */
const emailTemplateSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: [true, 'Template code is required'],
      unique: true,
      uppercase: true,
      trim: true,
      match: [/^[A-Z0-9_-]{3,50}$/, 'Template code must be 3-50 uppercase alphanumeric/underscore/hyphen characters']
    },
    name: {
      type: String,
      required: [true, 'Template name is required'],
      trim: true,
      maxlength: 120
    },
    stageTrigger: {
      type: String,
      enum: STAGE_TRIGGERS,
      default: 'manual'
    },
    subjectTemplate: {
      type: String,
      required: [true, 'Subject template is required'],
      trim: true,
      maxlength: 250
    },
    bodyTemplate: {
      type: String,
      required: [true, 'Body template is required'],
      trim: true
    },
    requiredVariables: {
      type: [String],
      default: []
    },
    isActive: {
      type: Boolean,
      default: true
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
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

emailTemplateSchema.index({ stageTrigger: 1, isActive: 1 });

emailTemplateSchema.pre('validate', function () {
  this.requiredVariables = extractVariables(this.subjectTemplate, this.bodyTemplate);
});

const EmailTemplate = mongoose.model('EmailTemplate', emailTemplateSchema);

module.exports = EmailTemplate;
module.exports.STAGE_TRIGGERS = STAGE_TRIGGERS;
