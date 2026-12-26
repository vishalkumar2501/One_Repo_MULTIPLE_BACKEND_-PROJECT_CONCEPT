const config = require('../config/env');

/**
 * Workspace-scoped Server-Sent Events (SSE) pub/sub broadcaster with
 * bounded per-workspace replay buffer for `Last-Event-ID` reconnection recovery.
 */
class WorkspaceEventBus {
  constructor(options = {}) {
    this.replayBufferSize = options.replayBufferSize || config.sse.replayBufferSize;
    this.subscribers = new Map(); // workspaceId -> Set<client>
    this.replayBuffers = new Map(); // workspaceId -> Array<eventEnvelope>
    this.sequence = 0;
    this.totalPublished = 0;
  }

  _formatSseFrame(envelope) {
    return (
      `id: ${envelope.id}\n` +
      `event: ${envelope.eventType}\n` +
      `data: ${JSON.stringify(envelope)}\n\n`
    );
  }

  publish(workspaceId, eventType, payload = {}, actorId = null) {
    const wsKey = String(workspaceId);
    this.sequence += 1;
    this.totalPublished += 1;

    const envelope = {
      id: String(this.sequence),
      workspaceId: wsKey,
      eventType,
      actorId: actorId ? String(actorId) : null,
      timestamp: new Date().toISOString(),
      payload
    };

    const buffer = this.replayBuffers.get(wsKey) || [];
    buffer.push(envelope);
    if (buffer.length > this.replayBufferSize) {
      buffer.shift();
    }
    this.replayBuffers.set(wsKey, buffer);

    const clients = this.subscribers.get(wsKey);
    if (clients && clients.size > 0) {
      const frame = this._formatSseFrame(envelope);
      for (const client of clients) {
        try {
          client.write(frame);
        } catch (_err) {
          clients.delete(client);
        }
      }
    }

    return envelope;
  }

  subscribe(workspaceId, writeFn, lastEventId = null) {
    const wsKey = String(workspaceId);
    if (!this.subscribers.has(wsKey)) {
      this.subscribers.set(wsKey, new Set());
    }

    const client = { write: writeFn };
    this.subscribers.get(wsKey).add(client);

    const replayed = this.getEventsSince(wsKey, lastEventId);
    for (const envelope of replayed) {
      try {
        client.write(this._formatSseFrame(envelope));
      } catch (_err) {
        this.subscribers.get(wsKey).delete(client);
        break;
      }
    }

    return () => {
      const set = this.subscribers.get(wsKey);
      if (set) {
        set.delete(client);
        if (set.size === 0) {
          this.subscribers.delete(wsKey);
        }
      }
    };
  }

  getEventsSince(workspaceId, lastEventId = null) {
    const buffer = this.replayBuffers.get(String(workspaceId)) || [];
    if (!lastEventId) return [];
    const lastIdNum = Number(lastEventId);
    if (!Number.isFinite(lastIdNum)) return [];
    return buffer.filter((ev) => Number(ev.id) > lastIdNum);
  }

  getRecentEvents(workspaceId, limit = 25) {
    const buffer = this.replayBuffers.get(String(workspaceId)) || [];
    return buffer.slice(-Math.max(1, limit)).reverse();
  }

  stats() {
    let activeSubscribers = 0;
    for (const set of this.subscribers.values()) {
      activeSubscribers += set.size;
    }
    return {
      activeWorkspaces: this.subscribers.size,
      activeSubscribers,
      totalPublished: this.totalPublished,
      sequence: this.sequence
    };
  }

  clear() {
    this.subscribers.clear();
    this.replayBuffers.clear();
    this.sequence = 0;
    this.totalPublished = 0;
  }
}

const workspaceEventBus = new WorkspaceEventBus();

module.exports = {
  WorkspaceEventBus,
  workspaceEventBus
};
