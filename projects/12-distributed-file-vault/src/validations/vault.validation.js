const Joi = require('joi');
const { ACL_PERMISSIONS, VISIBILITY_TYPES } = require('../models/fileObject.model');

const objectIdSchema = Joi.string().hex().length(24);

const initUploadSchema = {
  body: Joi.object({
    fileName: Joi.string().trim().min(1).max(200).required(),
    mimeType: Joi.string().trim().max(120).default('application/octet-stream'),
    totalSizeBytes: Joi.number().integer().min(0).required(),
    totalChunks: Joi.number().integer().min(1).max(1000).default(1),
    expectedSha256: Joi.string()
      .trim()
      .lowercase()
      .pattern(/^[a-f0-9]{64}$/)
      .allow(null)
      .optional(),
    visibility: Joi.string()
      .valid(...VISIBILITY_TYPES)
      .default('private'),
    tags: Joi.array().items(Joi.string().trim().max(30)).default([])
  })
};

const uploadPartSchema = {
  params: Joi.object({
    sessionId: objectIdSchema.required(),
    partNumber: Joi.number().integer().min(1).max(1000).required()
  }),
  body: Joi.object({
    chunkBase64: Joi.string().base64().required(),
    partSha256: Joi.string()
      .trim()
      .lowercase()
      .pattern(/^[a-f0-9]{64}$/)
      .optional()
  })
};

const completeUploadSchema = {
  params: Joi.object({
    sessionId: objectIdSchema.required()
  }),
  body: Joi.object({
    expectedSha256: Joi.string()
      .trim()
      .lowercase()
      .pattern(/^[a-f0-9]{64}$/)
      .optional()
  }).default({})
};

const listFilesQuerySchema = {
  query: Joi.object({
    visibility: Joi.string()
      .valid(...VISIBILITY_TYPES)
      .optional(),
    tag: Joi.string().trim().optional(),
    search: Joi.string().trim().optional(),
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20)
  })
};

const updateAclSchema = {
  params: Joi.object({
    id: objectIdSchema.required()
  }),
  body: Joi.object({
    visibility: Joi.string()
      .valid(...VISIBILITY_TYPES)
      .optional(),
    grant: Joi.object({
      userId: objectIdSchema.required(),
      permission: Joi.string()
        .valid(...ACL_PERMISSIONS)
        .required()
    }).optional(),
    revokeUserId: objectIdSchema.optional()
  }).or('visibility', 'grant', 'revokeUserId')
};

const createShareSchema = {
  params: Joi.object({
    fileId: objectIdSchema.required()
  }),
  body: Joi.object({
    expiresInSeconds: Joi.number().integer().min(10).max(604800).default(900),
    maxDownloads: Joi.number().integer().min(1).max(10000).allow(null).optional(),
    password: Joi.string().min(4).max(100).optional()
  }).default({})
};

module.exports = {
  initUploadSchema,
  uploadPartSchema,
  completeUploadSchema,
  listFilesQuerySchema,
  updateAclSchema,
  createShareSchema
};
