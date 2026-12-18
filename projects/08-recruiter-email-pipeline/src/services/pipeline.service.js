const crypto = require('crypto');
const config = require('../config/env');
const Candidate = require('../models/candidate.model');
const EmailTemplate = require('../models/emailTemplate.model');
const EmailDeliveryLog = require('../models/emailDeliveryLog.model');
const ApiError = require('../utils/apiError');
const { renderTemplate } = require('../utils/templateEngine');
const { emailJobQueue } = require('../utils/jobQueue');

/**
 * Pluggable email transport adapter (defaults to simulated async SMTP dispatch,
 * can be overridden in tests to inject transient or permanent provider failures).
 */
const mailTransport = {
  async dispatch({ messageId, to, subject, body }) {
    return { providerId: `prov_${messageId}`, accepted: [to], subject, bodyLength: body.length };
  }
};

/**
 * Register resilient worker handler on `emailJobQueue` for `dispatch_templated_email`.
 */
emailJobQueue.registerHandler('dispatch_templated_email', async (payload, job) => {
  const { deliveryLogId, messageId, to, subject, body, candidateId } = payload;

  try {
    await mailTransport.dispatch({ messageId, to, subject, body });

    await EmailDeliveryLog.findByIdAndUpdate(deliveryLogId, {
      $set: { status: 'sent', attempts: job.attempts, lastError: '' },
      $push: {
        events: { eventType: 'sent', details: `Dispatched on attempt ${job.attempts}` }
      }
    });

    if (candidateId) {
      await Candidate.findByIdAndUpdate(candidateId, { $set: { lastContactedAt: new Date() } });
    }
  } catch (err) {
    const isFinalAttempt = job.attempts > job.maxRetries;
    await EmailDeliveryLog.findByIdAndUpdate(deliveryLogId, {
      $set: {
        status: isFinalAttempt ? 'dead_letter' : 'failed',
        attempts: job.attempts,
        lastError: err.message || 'Dispatch error'
      },
      $push: {
        events: {
          eventType: isFinalAttempt ? 'dead_letter' : 'retry_failed',
          details: err.message || 'Dispatch error'
        }
      }
    });
    throw err;
  }
});

/**
 * Renders an EmailTemplate against candidate context, creates an EmailDeliveryLog,
 * and enqueues an async job on `emailJobQueue`.
 */
const queueTemplatedEmail = async ({ candidate, template, customVariables = {}, stageTrigger = 'manual' }) => {
  const context = {
    candidateName: candidate.name,
    candidateEmail: candidate.email,
    roleTitle: candidate.roleTitle,
    department: candidate.department,
    stage: candidate.stage,
    companyName: config.email.companyName,
    ...customVariables
  };

  let subject;
  let renderedBody;
  try {
    subject = renderTemplate(template.subjectTemplate, context, { escapeValues: false, strict: true });
    renderedBody = renderTemplate(template.bodyTemplate, context, { escapeValues: true, strict: true });
  } catch (err) {
    throw ApiError.badRequest(err.message);
  }

  const messageId = `msg_${crypto.randomBytes(6).toString('hex')}`;
  const deliveryLog = await EmailDeliveryLog.create({
    messageId,
    candidate: candidate._id,
    templateCode: template.code,
    recipientEmail: candidate.email,
    subject,
    renderedBody,
    stageTrigger,
    status: 'queued',
    events: [{ eventType: 'queued', details: `Queued from trigger "${stageTrigger}"` }]
  });

  const job = emailJobQueue.enqueue('dispatch_templated_email', {
    deliveryLogId: deliveryLog._id,
    messageId,
    to: candidate.email,
    subject,
    body: renderedBody,
    candidateId: candidate._id
  });

  return { deliveryLog, job };
};

/**
 * Advances a candidate's pipeline stage through the state machine and
 * automatically triggers any active EmailTemplate matching the new stage.
 */
const advanceCandidateStage = async ({
  candidateId,
  nextStage,
  note = '',
  customVariables = {},
  skipEmail = false,
  userId
}) => {
  const candidate = await Candidate.findById(candidateId);
  if (!candidate) {
    throw ApiError.notFound('Candidate not found');
  }

  try {
    candidate.transitionStage(nextStage, userId, note);
  } catch (err) {
    throw ApiError.badRequest(err.message);
  }

  await candidate.save();

  let triggeredEmail = null;
  if (!skipEmail) {
    const template = await EmailTemplate.findOne({ stageTrigger: nextStage, isActive: true });
    if (template) {
      const { deliveryLog, job } = await queueTemplatedEmail({
        candidate,
        template,
        customVariables,
        stageTrigger: nextStage
      });
      triggeredEmail = {
        messageId: deliveryLog.messageId,
        templateCode: template.code,
        jobId: job.id,
        status: deliveryLog.status
      };
    }
  }

  return { candidate, triggeredEmail };
};

/**
 * Sends a manual templated email to a candidate using a specified templateCode.
 */
const sendManualEmail = async ({ candidateId, templateCode, customVariables = {} }) => {
  const [candidate, template] = await Promise.all([
    Candidate.findById(candidateId),
    EmailTemplate.findOne({ code: templateCode.toUpperCase().trim(), isActive: true })
  ]);

  if (!candidate) {
    throw ApiError.notFound('Candidate not found');
  }
  if (!template) {
    throw ApiError.notFound(`Active email template "${templateCode}" not found`);
  }

  return queueTemplatedEmail({
    candidate,
    template,
    customVariables,
    stageTrigger: 'manual'
  });
};

module.exports = {
  mailTransport,
  queueTemplatedEmail,
  advanceCandidateStage,
  sendManualEmail
};
