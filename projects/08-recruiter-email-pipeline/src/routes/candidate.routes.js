const express = require('express');
const router = express.Router();
const {
  getCandidates,
  getCandidateById,
  createCandidate,
  transitionCandidateStage,
  sendManualCandidateEmail,
  getPipelineFunnelAnalytics
} = require('../controllers/candidate.controller');
const { authenticate, requireMinRole } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  idParamSchema,
  createCandidateSchema,
  transitionStageSchema,
  sendManualEmailSchema,
  queryCandidatesSchema
} = require('../validations/pipeline.validation');

router.use(authenticate);

// Analytics route precedes /:id
router.get('/analytics/funnel', requireMinRole('recruiter'), getPipelineFunnelAnalytics);

router.get('/', validate({ query: queryCandidatesSchema }), getCandidates);
router.get('/:id', validate({ params: idParamSchema }), getCandidateById);

router.post(
  '/',
  requireMinRole('recruiter'),
  validate({ body: createCandidateSchema }),
  createCandidate
);

router.patch(
  '/:id/stage',
  requireMinRole('recruiter'),
  validate({ params: idParamSchema, body: transitionStageSchema }),
  transitionCandidateStage
);

router.post(
  '/:id/email',
  requireMinRole('recruiter'),
  validate({ params: idParamSchema, body: sendManualEmailSchema }),
  sendManualCandidateEmail
);

module.exports = router;
