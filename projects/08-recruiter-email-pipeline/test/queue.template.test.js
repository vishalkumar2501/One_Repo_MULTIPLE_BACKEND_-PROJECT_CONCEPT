const { test, describe } = require('node:test');
const assert = require('node:assert');
const { extractVariables, renderTemplate } = require('../src/utils/templateEngine');
const { AsyncJobQueue } = require('../src/utils/jobQueue');
const { signWebhookPayload, verifyWebhookSignature } = require('../src/utils/webhookSignature');

describe('Project 08 - Template Engine, Async Job Queue & Webhook Signature Tests', () => {
  describe('Template Engine', () => {
    test('extractVariables and renderTemplate should interpolate variables safely', () => {
      const subject = 'Interview Invitation for {{roleTitle}}';
      const body = 'Hi {{candidateName}}, welcome to {{companyName}}!';

      const vars = extractVariables(subject, body);
      assert.deepStrictEqual(vars, ['roleTitle', 'candidateName', 'companyName']);

      const rendered = renderTemplate(body, {
        candidateName: '<script>Alice</script>',
        companyName: 'TalentFlow'
      }, { escapeValues: true });

      assert.strictEqual(rendered, 'Hi &lt;script&gt;Alice&lt;/script&gt;, welcome to TalentFlow!');
    });

    test('renderTemplate in strict mode should throw on missing variables', () => {
      assert.throws(
        () => renderTemplate('Hello {{candidateName}}', {}, { strict: true }),
        /Missing template variables: candidateName/
      );
    });
  });

  describe('AsyncJobQueue with Retries & Dead-Letter Queue', () => {
    test('should retry transient failures with backoff and succeed', async () => {
      const queue = new AsyncJobQueue({ maxRetries: 2, retryDelayMs: 5 });
      let attempts = 0;

      queue.registerHandler('send_mail', async () => {
        attempts += 1;
        if (attempts < 2) {
          throw new Error('Transient SMTP timeout');
        }
      });

      const job = queue.enqueue('send_mail', { to: 'a@b.com' }, { autoProcess: false });
      await queue.processAll();

      assert.strictEqual(job.status, 'completed');
      assert.strictEqual(job.attempts, 2);
      assert.strictEqual(queue.stats().completed, 1);
      assert.strictEqual(queue.stats().deadLetter, 0);
    });

    test('should move permanently failing jobs to DLQ and support retryDeadLetterQueue()', async () => {
      const queue = new AsyncJobQueue({ maxRetries: 1, retryDelayMs: 2 });
      let shouldFail = true;

      queue.registerHandler('send_mail', async () => {
        if (shouldFail) throw new Error('Provider 503');
      });

      const job = queue.enqueue('send_mail', { to: 'fail@b.com' }, { autoProcess: false });
      await queue.processAll();

      assert.strictEqual(job.status, 'dead_letter');
      assert.strictEqual(queue.stats().deadLetter, 1);

      shouldFail = false;
      const retriedCount = await queue.retryDeadLetterQueue();
      assert.strictEqual(retriedCount, 1);
      assert.strictEqual(queue.stats().deadLetter, 0);
      assert.strictEqual(queue.stats().completed, 1);
    });
  });

  describe('Webhook HMAC Signature', () => {
    test('signWebhookPayload and verifyWebhookSignature should validate authentic payloads', () => {
      const payload = { event: 'delivered', messageId: 'msg_123' };
      const sig = signWebhookPayload(payload);

      assert.strictEqual(verifyWebhookSignature(payload, sig), true);
      assert.strictEqual(verifyWebhookSignature(payload, '0'.repeat(sig.length)), false);
      assert.strictEqual(verifyWebhookSignature(payload, null), false);
    });
  });
});
