const crypto = require('crypto');
const ApiKey = require('../models/apiKey.model');
const WebhookEndpoint = require('../models/webhookEndpoint.model');
const RelayDelivery = require('../models/relayDelivery.model');
const ApiError = require('../utils/apiError');
const { signRelayPayload } = require('../utils/webhookSigner');
const { webhookRelayQueue } = require('../utils/relayQueue');
const { gatewayCircuitBreaker } = require('../utils/circuitBreaker');
const { buildPagination } = require('../utils/queryHelpers');

async function createApiKey(userId, payload) {
  const { rawKey, keyPrefix, keyHash } = ApiKey.generateKeyPair();
  const expiresAt = payload.expiresInDays
    ? new Date(Date.now() + payload.expiresInDays * 86400000)
    : null;

  const apiKey = await ApiKey.create({
    name: payload.name,
    ownerId: userId,
    keyPrefix,
    keyHash,
    scopes: payload.scopes,
    rateLimit: payload.rateLimit,
    expiresAt
  });

  return { apiKey, rawKey };
}

async function listUserApiKeys(userId) {
  return ApiKey.find({ ownerId: userId }).sort({ createdAt: -1 });
}

async function revokeApiKey(userId, keyId) {
  const key = await ApiKey.findOne({ _id: keyId, ownerId: userId });
  if (!key) {
    throw ApiError.notFound('API key not found');
  }
  key.isActive = false;
  await key.save();
  return key;
}

async function createWebhookEndpoint(userId, payload) {
  return WebhookEndpoint.create({
    ...payload,
    ownerId: userId
  });
}

async function listWebhookEndpoints(userId, role) {
  const filter = ['ops_manager', 'admin'].includes(role) ? {} : { ownerId: userId };
  return WebhookEndpoint.find(filter).sort({ createdAt: -1 });
}

async function updateWebhookEndpoint(userId, role, endpointId, payload) {
  const filter = ['ops_manager', 'admin'].includes(role)
    ? { _id: endpointId }
    : { _id: endpointId, ownerId: userId };
  const endpoint = await WebhookEndpoint.findOne(filter);
  if (!endpoint) {
    throw ApiError.notFound('Webhook endpoint not found');
  }

  Object.assign(endpoint, payload);
  await endpoint.save();
  return endpoint;
}

async function rotateEndpointSecret(userId, role, endpointId) {
  const filter = ['ops_manager', 'admin'].includes(role)
    ? { _id: endpointId }
    : { _id: endpointId, ownerId: userId };
  const endpoint = await WebhookEndpoint.findOne(filter);
  if (!endpoint) {
    throw ApiError.notFound('Webhook endpoint not found');
  }

  endpoint.signingSecret = `whsec_${crypto.randomBytes(20).toString('hex')}`;
  await endpoint.save();
  return endpoint;
}

async function publishWebhookEvent(ownerId, payload) {
  const eventId = payload.eventId || `evt_${crypto.randomBytes(10).toString('hex')}`;
  const endpoints = await WebhookEndpoint.find({ ownerId, isActive: true });
  const matchedEndpoints = endpoints.filter((ep) => ep.matchesEventTopic(payload.eventType));

  if (matchedEndpoints.length === 0) {
    return {
      eventId,
      eventType: payload.eventType,
      matchedEndpoints: 0,
      deliveries: []
    };
  }

  const deliveries = [];
  const jobs = [];

  for (const endpoint of matchedEndpoints) {
    const envelope = {
      eventId,
      eventType: payload.eventType,
      timestamp: new Date().toISOString(),
      data: payload.data
    };
    const signed = signRelayPayload(envelope, endpoint.signingSecret);

    const delivery = await RelayDelivery.create({
      eventId,
      eventType: payload.eventType,
      endpointId: endpoint._id,
      endpointUrl: endpoint.url,
      ownerId,
      payload: envelope,
      signatureHeader: signed.header,
      status: 'pending',
      maxRetries: endpoint.maxRetries
    });

    deliveries.push(delivery);

    const jobPromise = webhookRelayQueue.enqueue({
      deliveryId: delivery._id.toString(),
      endpointId: endpoint._id.toString(),
      ownerId: ownerId.toString(),
      url: endpoint.url,
      payload: envelope,
      maxRetries: endpoint.maxRetries,
      headers: {
        'Content-Type': 'application/json',
        'X-Relay-Event': payload.eventType,
        'X-Relay-Event-Id': eventId,
        'X-Relay-Signature': signed.header,
        ...(endpoint.customHeaders || {})
      },
      onAttempt: async ({ attemptNumber, statusCode, latencyMs, errorMessage, finalStatus, nextRetryAt }) => {
        delivery.attempts = attemptNumber;
        delivery.status = finalStatus;
        delivery.lastError = errorMessage || null;
        delivery.nextRetryAt = nextRetryAt || null;
        if (finalStatus === 'delivered') {
          delivery.deliveredAt = new Date();
        }
        delivery.attemptHistory.push({
          attemptNumber,
          statusCode,
          latencyMs,
          errorMessage
        });
        await RelayDelivery.findByIdAndUpdate(delivery._id, {
          $set: {
            attempts: delivery.attempts,
            status: delivery.status,
            lastError: delivery.lastError,
            nextRetryAt: delivery.nextRetryAt,
            deliveredAt: delivery.deliveredAt,
            attemptHistory: delivery.attemptHistory
          }
        });
      }
    });

    jobs.push(jobPromise);
  }

  if (payload.waitForDelivery !== false) {
    await Promise.all(jobs);
  }

  return {
    eventId,
    eventType: payload.eventType,
    matchedEndpoints: matchedEndpoints.length,
    deliveries
  };
}

async function listDeliveries(ownerId, role, query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const filter = ['ops_manager', 'admin'].includes(role) ? {} : { ownerId };
  if (query.status) filter.status = query.status;
  if (query.eventType) filter.eventType = query.eventType;

  const [deliveries, total] = await Promise.all([
    RelayDelivery.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    RelayDelivery.countDocuments(filter)
  ]);

  return { deliveries, pagination: buildPagination(total, page, limit) };
}

async function retryDeadLetterDeliveries(ownerId, role) {
  const isPrivileged = ['ops_manager', 'admin'].includes(role);
  const results = await webhookRelayQueue.replayDlq((job) =>
    isPrivileged ? true : String(job.ownerId || '') === String(ownerId)
  );
  return {
    replayedCount: results.length,
    results,
    queueStats: webhookRelayQueue.stats()
  };
}

function getCircuitBreakerSnapshot() {
  return {
    circuits: gatewayCircuitBreaker.snapshotAll(),
    queueStats: webhookRelayQueue.stats()
  };
}

function resetCircuitBreaker(targetKey) {
  return gatewayCircuitBreaker.reset(targetKey);
}

module.exports = {
  createApiKey,
  listUserApiKeys,
  revokeApiKey,
  createWebhookEndpoint,
  listWebhookEndpoints,
  updateWebhookEndpoint,
  rotateEndpointSecret,
  publishWebhookEvent,
  listDeliveries,
  retryDeadLetterDeliveries,
  getCircuitBreakerSnapshot,
  resetCircuitBreaker
};
