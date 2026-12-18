const express = require('express');
const router = express.Router();
const {
  getTemplates,
  createTemplate,
  updateTemplate,
  deleteTemplate
} = require('../controllers/template.controller');
const { authenticate, requireMinRole } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  idParamSchema,
  createTemplateSchema,
  updateTemplateSchema
} = require('../validations/pipeline.validation');

router.use(authenticate);

router.get('/', requireMinRole('recruiter'), getTemplates);

router.post(
  '/',
  requireMinRole('recruiter'),
  validate({ body: createTemplateSchema }),
  createTemplate
);

router.patch(
  '/:id',
  requireMinRole('recruiter'),
  validate({ params: idParamSchema, body: updateTemplateSchema }),
  updateTemplate
);

router.delete(
  '/:id',
  requireMinRole('hiring_manager'),
  validate({ params: idParamSchema }),
  deleteTemplate
);

module.exports = router;
