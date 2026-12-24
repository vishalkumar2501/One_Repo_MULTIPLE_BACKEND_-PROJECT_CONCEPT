const Joi = require('joi');
const { TENANT_ROLES } = require('../models/organization.model');
const { BILLING_INTERVALS } = require('../models/plan.model');
const { USAGE_METRICS } = require('../models/usageRecord.model');

const objectIdSchema = Joi.string().hex().length(24);

const createOrganizationSchema = {
  body: Joi.object({
    name: Joi.string().trim().min(2).max(80).required(),
    slug: Joi.string()
      .trim()
      .lowercase()
      .pattern(/^[a-z0-9-]+$/)
      .min(2)
      .max(60)
      .optional(),
    billingEmail: Joi.string().trim().email().lowercase().required(),
    currency: Joi.string().trim().uppercase().length(3).default('USD'),
    taxRateBps: Joi.number().integer().min(0).max(5000).default(1000)
  })
};

const addMemberSchema = {
  params: Joi.object({
    orgId: objectIdSchema.required()
  }),
  body: Joi.object({
    userId: objectIdSchema.required(),
    role: Joi.string()
      .valid(...TENANT_ROLES)
      .default('member')
  })
};

const createPlanSchema = {
  body: Joi.object({
    code: Joi.string()
      .trim()
      .uppercase()
      .pattern(/^[A-Z0-9_-]{2,40}$/)
      .required(),
    name: Joi.string().trim().min(2).max(80).required(),
    description: Joi.string().trim().max(300).allow('').default(''),
    billingInterval: Joi.string()
      .valid(...BILLING_INTERVALS)
      .default('monthly'),
    basePriceCents: Joi.number().integer().min(0).required(),
    seatPriceCents: Joi.number().integer().min(0).default(0),
    currency: Joi.string().trim().uppercase().length(3).default('USD'),
    trialDays: Joi.number().integer().min(0).max(90).default(14),
    entitlements: Joi.object({
      includedSeats: Joi.number().integer().min(1).default(5),
      apiCallsIncluded: Joi.number().integer().min(0).default(10000),
      storageGbIncluded: Joi.number().integer().min(0).default(10)
    }).default({}),
    meteredRates: Joi.object({
      api_calls: Joi.number().integer().min(0).default(1),
      storage_gb: Joi.number().integer().min(0).default(50)
    }).default({})
  })
};

const createSubscriptionSchema = {
  body: Joi.object({
    planCode: Joi.string().trim().uppercase().required(),
    seatCount: Joi.number().integer().min(1).max(10000).default(1),
    startWithTrial: Joi.boolean().default(true)
  })
};

const changePlanSchema = {
  params: Joi.object({
    id: objectIdSchema.required()
  }),
  body: Joi.object({
    newPlanCode: Joi.string().trim().uppercase().required(),
    seatCount: Joi.number().integer().min(1).max(10000).optional(),
    effectiveAt: Joi.date().iso().optional()
  })
};

const cancelSubscriptionSchema = {
  params: Joi.object({
    id: objectIdSchema.required()
  }),
  body: Joi.object({
    immediate: Joi.boolean().default(false),
    reason: Joi.string().trim().max(240).allow('').default('')
  })
};

const recordUsageSchema = {
  body: Joi.object({
    metric: Joi.string()
      .valid(...USAGE_METRICS)
      .required(),
    quantity: Joi.number().integer().min(1).max(10000000).required(),
    idempotencyKey: Joi.string().trim().min(4).max(120).optional(),
    recordedAt: Joi.date().iso().optional(),
    metadata: Joi.object().optional()
  })
};

const usageSummaryQuerySchema = {
  query: Joi.object({
    billingPeriodKey: Joi.string()
      .pattern(/^\d{4}-\d{2}$/)
      .optional()
  })
};

const generateInvoiceSchema = {
  body: Joi.object({
    billingPeriodKey: Joi.string()
      .pattern(/^\d{4}-\d{2}$/)
      .optional(),
    idempotencyKey: Joi.string().trim().min(4).max(120).optional()
  })
};

const listInvoicesQuerySchema = {
  query: Joi.object({
    status: Joi.string().valid('draft', 'open', 'paid', 'void', 'uncollectible').optional(),
    billingPeriodKey: Joi.string()
      .pattern(/^\d{4}-\d{2}$/)
      .optional(),
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20)
  })
};

const paymentWebhookSchema = {
  body: Joi.object({
    eventId: Joi.string().trim().min(4).max(120).required(),
    eventType: Joi.string()
      .valid('invoice.payment_succeeded', 'invoice.payment_failed', 'invoice.voided')
      .required(),
    invoiceId: objectIdSchema.required(),
    amountPaidCents: Joi.number().integer().min(0).optional(),
    paymentReference: Joi.string().trim().max(120).optional(),
    failureReason: Joi.string().trim().max(240).optional()
  })
};

module.exports = {
  createOrganizationSchema,
  addMemberSchema,
  createPlanSchema,
  createSubscriptionSchema,
  changePlanSchema,
  cancelSubscriptionSchema,
  recordUsageSchema,
  usageSummaryQuerySchema,
  generateInvoiceSchema,
  listInvoicesQuerySchema,
  paymentWebhookSchema
};
