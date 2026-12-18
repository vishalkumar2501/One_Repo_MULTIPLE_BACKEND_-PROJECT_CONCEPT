const EmailTemplate = require('../models/emailTemplate.model');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');

const getTemplates = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.stageTrigger) filter.stageTrigger = req.query.stageTrigger;
  if (req.query.isActive !== undefined) filter.isActive = req.query.isActive === 'true';

  const templates = await EmailTemplate.find(filter).sort({ stageTrigger: 1, createdAt: -1 });
  ApiResponse.ok(res, { count: templates.length, templates }, 'Email templates retrieved successfully');
});

const createTemplate = asyncHandler(async (req, res) => {
  const code = req.body.code.toUpperCase().trim();
  const existing = await EmailTemplate.findOne({ code }).select('_id').lean();
  if (existing) {
    throw ApiError.conflict(`Email template "${code}" already exists`);
  }

  const template = await EmailTemplate.create({
    ...req.body,
    code,
    createdBy: req.user._id
  });

  ApiResponse.created(res, { template }, 'Email template created successfully');
});

const updateTemplate = asyncHandler(async (req, res) => {
  const template = await EmailTemplate.findById(req.params.id);
  if (!template) {
    throw ApiError.notFound('Email template not found');
  }

  for (const field of ['name', 'stageTrigger', 'subjectTemplate', 'bodyTemplate', 'isActive']) {
    if (req.body[field] !== undefined) {
      template[field] = req.body[field];
    }
  }

  await template.save();
  ApiResponse.ok(res, { template }, 'Email template updated successfully');
});

const deleteTemplate = asyncHandler(async (req, res) => {
  const template = await EmailTemplate.findById(req.params.id);
  if (!template) {
    throw ApiError.notFound('Email template not found');
  }

  await EmailTemplate.deleteOne({ _id: template._id });
  ApiResponse.ok(res, { id: template._id }, 'Email template deleted successfully');
});

module.exports = {
  getTemplates,
  createTemplate,
  updateTemplate,
  deleteTemplate
};
