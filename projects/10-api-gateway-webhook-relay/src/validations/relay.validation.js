const Joi = require('joi');
const { API_SCOPES } = require('../models/apiKey.model');

const objectIdSchema = Joi.string().hex().length(24);

const createApiKeySchema = {
  body: Joi.object({
    name: Joi.string().trim().min(2).max(80).required(),
    scopes: Joi.array()
      .items(Joi.string().valid(...API_SCOPES))
      .min(1)
      .default(['relay:publish', 'notify:send']),
    rateLimit: Joi.object({
      capacity: Joi.number().integer().min(1).max(10000).default(60),
      refillPerSec: Joi.number().min(0.05).max(1000).default(1)
    }).default({}),
    expiresInDays: Joi.number().integer().min(1).max(365).optional()
  })
};

const createEndpointSchema = {
  body: Joi.object({
    name: Joi.string().trim().min(2).max(80).required(),
    url: Joi.string()
      .trim()
      .uri({ scheme: ['http', 'https'] })
      .required(),
    subscribedEvents: Joi.array().items(Joi.string().trim().min(1)).min(1).default(['*']),
    customHeaders: Joi.object().default({}),
    maxRetries: Joi.number().integer().min(0).max(10).default(3)
  })
};

const updateEndpointSchema = {
  params: Joi.object({
    id: objectIdSchema.required()
  }),
  body: Joi.object({
    name: Joi.string().trim().min(2).max(80).optional(),
    url: Joi.string()
      .trim()
      .uri({ scheme: ['http', 'https'] })
      .optional(),
    subscribedEvents: Joi.array().items(Joi.string().trim().min(1)).min(1).optional(),
    isActive: Joi.boolean().optional(),
    maxRetries: Joi.number().integer().min(0).max(10).optional()
  }).min(1)
};

const publishEventSchema = {
  body: Joi.object({
    eventType: Joi.string()
      .trim()
      .pattern(/^[a-z0-9_.-]+$/i)
      .required(),
    data: Joi.object().required(),
    eventId: Joi.string().trim().min(4).max(120).optional(),
    waitForDelivery: Joi.boolean().default(true)
  })
};

const listDeliveriesQuerySchema = {
  query: Joi.object({
    status: Joi.string().valid('pending', 'delivering', 'delivered', 'retrying', 'dlq').optional(),
    eventType: Joi.string().trim().optional(),
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20)
  })
};

module.exports = {
  createApiKeySchema,
  createEndpointSchema,
  updateEndpointSchema,
  publishEventSchema,
  listDeliveriesQuerySchema
};
