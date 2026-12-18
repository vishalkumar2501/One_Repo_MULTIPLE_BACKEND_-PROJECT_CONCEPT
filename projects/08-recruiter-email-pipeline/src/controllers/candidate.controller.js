const Candidate = require('../models/candidate.model');
const EmailDeliveryLog = require('../models/emailDeliveryLog.model');
const pipelineService = require('../services/pipeline.service');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');
const { escapeRegex, buildPagination } = require('../utils/queryHelpers');

const getCandidates = asyncHandler(async (req, res) => {
  const { stage, roleTitle, search, isArchived, page = 1, limit = 20 } = req.query;

  const filter = {};
  if (stage) filter.stage = stage;
  if (roleTitle) filter.roleTitle = new RegExp(escapeRegex(roleTitle), 'i');
  if (typeof isArchived === 'boolean') filter.isArchived = isArchived;
  if (search) {
    const safe = escapeRegex(search);
    filter.$or = [
      { name: { $regex: safe, $options: 'i' } },
      { email: { $regex: safe, $options: 'i' } },
      { roleTitle: { $regex: safe, $options: 'i' } }
    ];
  }

  const skip = (page - 1) * limit;
  const [candidates, total] = await Promise.all([
    Candidate.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('recruiter', 'name email'),
    Candidate.countDocuments(filter)
  ]);

  ApiResponse.ok(
    res,
    { candidates, pagination: buildPagination(total, page, limit) },
    'Candidates retrieved successfully'
  );
});

const getCandidateById = asyncHandler(async (req, res) => {
  const candidate = await Candidate.findById(req.params.id).populate('recruiter', 'name email');
  if (!candidate) {
    throw ApiError.notFound('Candidate not found');
  }

  const deliveryLogs = await EmailDeliveryLog.find({ candidate: candidate._id })
    .sort({ createdAt: -1 })
    .limit(20);

  ApiResponse.ok(res, { candidate, deliveryLogs }, 'Candidate retrieved successfully');
});

const createCandidate = asyncHandler(async (req, res) => {
  const existing = await Candidate.findOne({
    email: req.body.email.toLowerCase().trim(),
    roleTitle: req.body.roleTitle.trim()
  })
    .select('_id')
    .lean();

  if (existing) {
    throw ApiError.conflict('Candidate has already applied for this role');
  }

  const candidate = await Candidate.create({
    ...req.body,
    recruiter: req.user._id
  });

  ApiResponse.created(res, { candidate }, 'Candidate added to pipeline');
});

const transitionCandidateStage = asyncHandler(async (req, res) => {
  const result = await pipelineService.advanceCandidateStage({
    candidateId: req.params.id,
    nextStage: req.body.stage,
    note: req.body.note,
    customVariables: req.body.customVariables,
    skipEmail: req.body.skipEmail,
    userId: req.user._id
  });

  ApiResponse.ok(
    res,
    result,
    `Candidate moved to "${result.candidate.stage}"`
  );
});

const sendManualCandidateEmail = asyncHandler(async (req, res) => {
  const { deliveryLog, job } = await pipelineService.sendManualEmail({
    candidateId: req.params.id,
    templateCode: req.body.templateCode,
    customVariables: req.body.customVariables
  });

  ApiResponse.accepted(
    res,
    { messageId: deliveryLog.messageId, jobId: job.id, status: deliveryLog.status },
    'Templated email queued for async delivery'
  );
});

const getPipelineFunnelAnalytics = asyncHandler(async (_req, res) => {
  const [funnelResult, emailStats] = await Promise.all([
    Candidate.aggregate([
      { $match: { isArchived: false } },
      {
        $group: {
          _id: '$stage',
          count: { $sum: 1 }
        }
      }
    ]),
    EmailDeliveryLog.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 }
        }
      }
    ])
  ]);

  ApiResponse.ok(
    res,
    {
      stageBreakdown: funnelResult,
      emailDeliveryBreakdown: emailStats
    },
    'Recruitment pipeline funnel & email analytics retrieved successfully'
  );
});

module.exports = {
  getCandidates,
  getCandidateById,
  createCandidate,
  transitionCandidateStage,
  sendManualCandidateEmail,
  getPipelineFunnelAnalytics
};
