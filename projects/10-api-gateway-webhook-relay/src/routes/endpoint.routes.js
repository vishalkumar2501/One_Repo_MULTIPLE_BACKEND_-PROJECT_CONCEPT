const express = require('express');
const {
  createEndpoint,
  listEndpoints,
  updateEndpoint,
  rotateSecret
} = require('../controllers/endpoint.controller');
const { authenticate, requireMinRole } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { createEndpointSchema, updateEndpointSchema } = require('../validations/relay.validation');

const router = express.Router();

router.use(authenticate);

router.post('/', requireMinRole('developer'), validate(createEndpointSchema), createEndpoint);
router.get('/', listEndpoints);
router.patch('/:id', requireMinRole('developer'), validate(updateEndpointSchema), updateEndpoint);
router.post('/:id/rotate-secret', requireMinRole('developer'), rotateSecret);

module.exports = router;
