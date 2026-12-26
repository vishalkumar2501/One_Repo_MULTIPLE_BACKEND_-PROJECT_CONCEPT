const Joi = require('joi');
const { ROLES } = require('../models/user.model');

const registerSchema = {
  body: Joi.object({
    name: Joi.string().trim().min(2).max(60).required(),
    username: Joi.string()
      .trim()
      .lowercase()
      .pattern(/^[a-z0-9._-]{2,40}$/)
      .optional(),
    email: Joi.string().trim().email().lowercase().required(),
    password: Joi.string().min(6).max(128).required(),
    role: Joi.string()
      .valid(...ROLES)
      .default('member')
  })
};

const loginSchema = {
  body: Joi.object({
    email: Joi.string().trim().email().lowercase().required(),
    password: Joi.string().required()
  })
};

module.exports = {
  registerSchema,
  loginSchema
};
