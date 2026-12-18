const crypto = require('crypto');
const config = require('../config/env');

/**
 * Resilient in-memory Asynchronous Job Queue with exponential backoff retries
 * and a Dead-Letter Queue (DLQ) for permanently failed jobs.
 */
class AsyncJobQueue {
  constructor(options = {}) {
    this.maxRetries = options.maxRetries !== undefined ? options.maxRetries : config.queue.maxRetries;
    this.retryDelayMs =
      options.retryDelayMs !== undefined ? options.retryDelayMs : config.queue.retryDelayMs;
    this.handlers = new Map();
    this.pending = [];
    this.completed = [];
    this.deadLetterQueue = [];
    this.isProcessing = false;
  }

  /**
   * Registers an async worker handler for a named job type.
   */
  registerHandler(jobType, handlerFn) {
    this.handlers.set(jobType, handlerFn);
  }

  /**
   * Enqueues a new background job and triggers non-blocking worker execution.
   */
  enqueue(jobType, payload, options = {}) {
    const job = {
      id: `job_${crypto.randomBytes(6).toString('hex')}`,
      type: jobType,
      payload,
      attempts: 0,
      maxRetries: options.maxRetries !== undefined ? options.maxRetries : this.maxRetries,
      status: 'queued',
      lastError: null,
      createdAt: new Date().toISOString(),
      completedAt: null
    };

    this.pending.push(job);
    if (options.autoProcess !== false) {
      setImmediate(() => {
        this.processAll().catch(() => {});
      });
    }

    return job;
  }

  /**
   * Processes all pending jobs sequentially with exponential backoff retry handling.
   */
  async processAll() {
    if (this.isProcessing) return;
    this.isProcessing = true;

    try {
      while (this.pending.length > 0) {
        const job = this.pending.shift();
        await this.executeJob(job);
      }
    } finally {
      this.isProcessing = false;
    }
  }

  async executeJob(job) {
    const handler = this.handlers.get(job.type);
    if (!handler) {
      job.status = 'dead_letter';
      job.lastError = `No worker handler registered for job type "${job.type}"`;
      this.deadLetterQueue.push(job);
      return job;
    }

    while (job.attempts <= job.maxRetries) {
      job.attempts += 1;
      job.status = 'processing';
      try {
        await handler(job.payload, job);
        job.status = 'completed';
        job.completedAt = new Date().toISOString();
        this.completed.push(job);
        return job;
      } catch (err) {
        job.lastError = err.message || 'Unknown worker error';
        if (job.attempts > job.maxRetries) {
          job.status = 'dead_letter';
          this.deadLetterQueue.push(job);
          return job;
        }
        const delay = this.retryDelayMs * Math.pow(2, job.attempts - 1);
        if (delay > 0) {
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
      }
    }
    return job;
  }

  /**
   * Moves all dead-letter jobs back into the pending queue for reprocessing.
   */
  async retryDeadLetterQueue() {
    const items = this.deadLetterQueue.splice(0, this.deadLetterQueue.length);
    for (const job of items) {
      job.attempts = 0;
      job.status = 'queued';
      job.lastError = null;
      this.pending.push(job);
    }
    await this.processAll();
    return items.length;
  }

  clear() {
    this.pending.length = 0;
    this.completed.length = 0;
    this.deadLetterQueue.length = 0;
  }

  stats() {
    return {
      pending: this.pending.length,
      completed: this.completed.length,
      deadLetter: this.deadLetterQueue.length,
      isProcessing: this.isProcessing,
      maxRetries: this.maxRetries
    };
  }
}

const emailJobQueue = new AsyncJobQueue();

module.exports = {
  AsyncJobQueue,
  emailJobQueue
};
