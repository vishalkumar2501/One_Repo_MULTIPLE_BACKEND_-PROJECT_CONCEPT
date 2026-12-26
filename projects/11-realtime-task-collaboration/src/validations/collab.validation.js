const Joi = require('joi');
const { WORKSPACE_ROLES } = require('../models/workspace.model');
const { PRIORITIES } = require('../models/task.model');

const objectIdSchema = Joi.string().hex().length(24);

const createWorkspaceSchema = {
  body: Joi.object({
    name: Joi.string().trim().min(2).max(80).required(),
    slug: Joi.string()
      .trim()
      .lowercase()
      .pattern(/^[a-z0-9-]+$/)
      .min(2)
      .max(60)
      .optional(),
    keyPrefix: Joi.string()
      .trim()
      .uppercase()
      .pattern(/^[A-Z0-9]{2,8}$/)
      .default('TASK')
  })
};

const addWorkspaceMemberSchema = {
  params: Joi.object({
    workspaceId: objectIdSchema.required()
  }),
  body: Joi.object({
    userId: objectIdSchema.required(),
    role: Joi.string()
      .valid(...WORKSPACE_ROLES.filter((r) => r !== 'owner'))
      .default('editor')
  })
};

const createBoardSchema = {
  body: Joi.object({
    name: Joi.string().trim().min(2).max(80).required(),
    description: Joi.string().trim().max(300).allow('').default(''),
    columns: Joi.array()
      .items(
        Joi.object({
          columnId: Joi.string()
            .trim()
            .lowercase()
            .pattern(/^[a-z0-9_-]+$/)
            .required(),
          name: Joi.string().trim().min(1).max(40).required(),
          position: Joi.number().integer().min(0).required(),
          wipLimit: Joi.number().integer().min(1).allow(null).default(null),
          isDoneColumn: Joi.boolean().default(false)
        })
      )
      .min(1)
      .optional()
  })
};

const updateColumnWipSchema = {
  params: Joi.object({
    boardId: objectIdSchema.required(),
    columnId: Joi.string().trim().lowercase().required()
  }),
  body: Joi.object({
    name: Joi.string().trim().min(1).max(40).optional(),
    wipLimit: Joi.number().integer().min(1).allow(null).optional(),
    isDoneColumn: Joi.boolean().optional()
  }).min(1)
};

const createTaskSchema = {
  body: Joi.object({
    boardId: objectIdSchema.required(),
    columnId: Joi.string().trim().lowercase().default('backlog'),
    title: Joi.string().trim().min(2).max(160).required(),
    description: Joi.string().trim().max(4000).allow('').default(''),
    priority: Joi.string()
      .valid(...PRIORITIES)
      .default('medium'),
    labels: Joi.array().items(Joi.string().trim().max(30)).default([]),
    assignees: Joi.array().items(objectIdSchema).default([]),
    dueDate: Joi.date().iso().allow(null).default(null),
    checklist: Joi.array()
      .items(
        Joi.object({
          text: Joi.string().trim().min(1).max(160).required(),
          completed: Joi.boolean().default(false)
        })
      )
      .default([])
  })
};

const moveTaskSchema = {
  params: Joi.object({
    id: objectIdSchema.required()
  }),
  body: Joi.object({
    targetColumnId: Joi.string().trim().lowercase().required(),
    prevPosition: Joi.number().allow(null).default(null),
    nextPosition: Joi.number().allow(null).default(null),
    expectedVersion: Joi.number().integer().min(1).optional()
  })
};

const updateTaskSchema = {
  params: Joi.object({
    id: objectIdSchema.required()
  }),
  body: Joi.object({
    title: Joi.string().trim().min(2).max(160).optional(),
    description: Joi.string().trim().max(4000).allow('').optional(),
    priority: Joi.string()
      .valid(...PRIORITIES)
      .optional(),
    labels: Joi.array().items(Joi.string().trim().max(30)).optional(),
    assignees: Joi.array().items(objectIdSchema).optional(),
    dueDate: Joi.date().iso().allow(null).optional(),
    checklist: Joi.array()
      .items(
        Joi.object({
          text: Joi.string().trim().min(1).max(160).required(),
          completed: Joi.boolean().default(false)
        })
      )
      .optional()
  }).min(1)
};

const createCommentSchema = {
  params: Joi.object({
    taskId: objectIdSchema.required()
  }),
  body: Joi.object({
    body: Joi.string().trim().min(1).max(2000).required(),
    parentCommentId: objectIdSchema.allow(null).default(null)
  })
};

const feedQuerySchema = {
  query: Joi.object({
    workspaceId: objectIdSchema.optional(),
    taskId: objectIdSchema.optional(),
    action: Joi.string().trim().optional(),
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(25)
  })
};

module.exports = {
  createWorkspaceSchema,
  addWorkspaceMemberSchema,
  createBoardSchema,
  updateColumnWipSchema,
  createTaskSchema,
  moveTaskSchema,
  updateTaskSchema,
  createCommentSchema,
  feedQuerySchema
};
