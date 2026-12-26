const config = require('../config/env');
const { workspaceEventBus } = require('../utils/eventBus');
const ApiResponse = require('../utils/apiResponse');

/**
 * Establishes a Server-Sent Events (SSE) live stream scoped to `req.workspace`.
 * Replays missed events when `Last-Event-ID` header or `lastEventId` query param is provided.
 */
const streamWorkspaceEvents = (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  const lastEventId = req.headers['last-event-id'] || req.query.lastEventId || null;
  res.write(
    `event: connected\ndata: ${JSON.stringify({
      workspaceId: req.workspace._id.toString(),
      userId: req.user.id,
      replayedSince: lastEventId
    })}\n\n`
  );

  const unsubscribe = workspaceEventBus.subscribe(
    req.workspace._id.toString(),
    (chunk) => res.write(chunk),
    lastEventId
  );

  const heartbeat = setInterval(() => {
    try {
      res.write(`: heartbeat ${Date.now()}\n\n`);
    } catch (_err) {
      clearInterval(heartbeat);
    }
  }, config.sse.heartbeatMs);
  if (heartbeat.unref) heartbeat.unref();

  req.on('close', () => {
    clearInterval(heartbeat);
    unsubscribe();
    res.end();
  });
};

const getRecentStreamEvents = (req, res) => {
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
  const events = workspaceEventBus.getRecentEvents(req.workspace._id.toString(), limit);
  ApiResponse.ok(
    res,
    { workspaceId: req.workspace._id, events, count: events.length },
    'Recent workspace SSE events retrieved'
  );
};

module.exports = {
  streamWorkspaceEvents,
  getRecentStreamEvents
};
