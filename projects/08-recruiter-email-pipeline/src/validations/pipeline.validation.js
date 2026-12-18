const Joi = require('joi');
const { PIPELINE_STAGES } = require('../models/candidate.model');
const { STAGE_TRIGGERS } = require('../models/emailTemplate.model');

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

const idParamSchema = Joi.object({
  id: Joi.string().pattern(OBJECT_ID_REGEX).required().messages({
    'string.pattern.base': 'Invalid resource ID format'
  })
});

const createTemplateSchema = Joi.object({
  code: Joi.string().trim().uppercase().pattern(/^[A-Z0-9_-]{3,50}$/).required(),
  name: Joi.string().trim().min(2).max(120).required(),
  stageTrigger: Joi.string().valid(...STAGE_TRIGGERS).default('manual'),
  subjectTemplate: Joi.string().trim().min(3).max(250).required(),
  bodyTemplate: Joi.string().trim().min(10).required(),
  isActive: Joi.boolean().default(true)
});

const updateTemplateSchema = Joi.object({
  name: Joi.string().trim().min(2).max(120).optional(),
  stageTrigger: Joi.string().valid(...STAGE_TRIGGERS).optional(),
  subjectTemplate: Joi.string().trim().min(3).max(250).optional(),
  bodyTemplate: Joi.string().trim().min(10).optional(),
  isActive: Joi.boolean().optional()
})
  .min(1)
  .messages({ 'object.min': 'At least one field must be provided to update template' });

const createCandidateSchema = Joi.object({
  name: Joi.string().trim().min(2).max(80).required(),
  email: Joi.string().trim().lowercase().email().required(),
  phone: Joi.string().trim().max(30).allow('').optional(),
  roleTitle: Joi.string().trim().min(2).max(120).required(),
  department: Joi.string().trim().max(60).optional(),
  source: Joi.string().trim().max(60).optional(),
  resumeUrl: Joi.string().trim().uri().allow('').optional()
});

const transitionStageSchema = Joi.object({
  stage: Joi.string().valid(...PIPELINE_STAGES).required(),
  note: Joi.string().trim().max(300).allow('').optional(),
  customVariables: Joi.object().pattern(Joi.string(), Joi.alternatives(Joi.string(), Joi.number())).optional(),
  skipEmail: Joi.boolean().default(false)
});

const sendManualEmailSchema = Joi.object({
  templateCode: Joi.string().trim().uppercase().required(),
  customVariables: Joi.object().pattern(Joi.string(), Joi.alternatives(Joi.string(), Joi.number())).optional()
});

const queryCandidatesSchema = Joi.object({
  stage: Joi.string().valid(...PIPELINE_STAGES).optional(),
  roleTitle: Joi.string().trim().optional(),
  search: Joi.string().trim().max(100).optional(),
  isArchived: Joi.boolean().optional(),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20)
});

const emailWebhookEventSchema = Joi.object({
  messageId: Joi.string().trim().required(),
  eventType: Joi.string().valid('sent', 'delivered', 'opened', 'bounced', 'complained').required(),
  details: Joi.string().trim().max(300).allow('').optional(),
  timestamp: Joi.date().optional()
});

module.exports = {
  idParamSchema,
  createTemplateSchema,
  updateTemplateSchema,
  createCandidateSchema,
  transitionStageSchema,
  sendManualEmailSchema,
  queryCandidatesSchema,
  emailWebhookEventSchema
};
