const crypto = require('crypto');
const { gatewayCircuitBreaker } = require('./circuitBreaker');

/**
 * Multi-channel notification adapter hub with circuit-breaker protection
 * and ordered fallback routing (e.g., push -> sms -> email).
 */
class ChannelDispatcher {
  constructor(circuitBreaker = gatewayCircuitBreaker) {
    this.circuitBreaker = circuitBreaker;
    this.adapters = {
      email: async ({ recipient, subject, message }) => ({
        providerId: `smtp_${crypto.randomBytes(6).toString('hex')}`,
        channel: 'email',
        recipient,
        subject,
        preview: message.slice(0, 40)
      }),
      sms: async ({ recipient, message }) => ({
        providerId: `twilio_${crypto.randomBytes(6).toString('hex')}`,
        channel: 'sms',
        recipient,
        preview: message.slice(0, 40)
      }),
      slack: async ({ recipient, message }) => ({
        providerId: `slack_${crypto.randomBytes(6).toString('hex')}`,
        channel: 'slack',
        recipient,
        preview: message.slice(0, 40)
      }),
      push: async ({ recipient, subject, message }) => ({
        providerId: `fcm_${crypto.randomBytes(6).toString('hex')}`,
        channel: 'push',
        recipient,
        subject,
        preview: message.slice(0, 40)
      })
    };
  }

  async dispatchWithFallback({ primaryChannel, fallbackChannels = [], recipient, subject, message, metadata = {} }) {
    const orderedChannels = [primaryChannel, ...fallbackChannels.filter((c) => c !== primaryChannel)];
    const attempts = [];

    for (let i = 0; i < orderedChannels.length; i += 1) {
      const channel = orderedChannels[i];
      const targetKey = `channel:${channel}`;
      const gate = this.circuitBreaker.canExecute(targetKey);

      if (!gate.allowed) {
        attempts.push({
          channel,
          success: false,
          latencyMs: 0,
          errorMessage: `Circuit breaker OPEN for ${targetKey}`
        });
        continue;
      }

      const adapter = this.adapters[channel];
      if (!adapter) {
        attempts.push({
          channel,
          success: false,
          latencyMs: 0,
          errorMessage: `Unsupported channel '${channel}'`
        });
        continue;
      }

      const start = Date.now();
      try {
        const result = await adapter({ recipient, subject, message, metadata });
        const latencyMs = Date.now() - start;
        this.circuitBreaker.recordSuccess(targetKey);
        attempts.push({
          channel,
          providerId: result?.providerId || `msg_${crypto.randomBytes(5).toString('hex')}`,
          success: true,
          latencyMs,
          errorMessage: null
        });

        return {
          status: i === 0 ? 'sent' : 'fallback_sent',
          deliveredChannel: channel,
          attempts
        };
      } catch (err) {
        const latencyMs = Date.now() - start;
        this.circuitBreaker.recordFailure(targetKey, err.message);
        attempts.push({
          channel,
          success: false,
          latencyMs,
          errorMessage: err.message
        });
      }
    }

    return {
      status: 'failed',
      deliveredChannel: null,
      attempts
    };
  }
}

const channelDispatcher = new ChannelDispatcher();

module.exports = {
  ChannelDispatcher,
  channelDispatcher
};
