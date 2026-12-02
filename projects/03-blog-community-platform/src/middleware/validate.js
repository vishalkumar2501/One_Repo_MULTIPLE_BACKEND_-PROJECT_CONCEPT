const Joi = require('joi');
const ApiError = require('../utils/apiError');

/**
 * Express middleware factory validating request `body`, `query`, and/or `params`
 * against Joi schemas, stripping unknown keys and normalizing values.
 *
 * @param {Object|import('joi').Schema} schema - Joi schema or `{ body, query, params }` map
 * @returns {Function} Express middleware
 */
const validate = (schema) => {
  return (req, _res, next) => {
    const targets = {};

    if (Joi.isSchema(schema)) {
      targets.body = schema;
    } else {
      if (schema.body) targets.body = schema.body;
      if (schema.query) targets.query = schema.query;
      if (schema.params) targets.params = schema.params;
    }

    const errors = [];

    for (const [key, joiSchema] of Object.entries(targets)) {
      const payload = req[key] || {};
      const { error, value } = joiSchema.validate(payload, {
        abortEarly: false,
        stripUnknown: true,
        allowUnknown: false
      });

      if (error) {
        error.details.forEach((detail) => {
          errors.push({
            field: detail.path.join('.'),
            message: detail.message.replace(/['"]/g, '')
          });
        });
      } else {
        req[key] = value;
      }
    }

    if (errors.length > 0) {
      return next(ApiError.badRequest('Validation failed', errors));
    }

    return next();
  };
};

module.exports = validate;
