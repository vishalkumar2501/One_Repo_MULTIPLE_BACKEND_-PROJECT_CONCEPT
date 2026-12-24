const express = require('express');
const { createApiKey, listApiKeys, revokeApiKey } = require('../controllers/apiKey.controller');
const { authenticate, requireMinRole } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { createApiKeySchema } = require('../validations/relay.validation');

const router = express.Router();

router.use(authenticate);

router.post('/', requireMinRole('developer'), validate(createApiKeySchema), createApiKey);
router.get('/', listApiKeys);
router.delete('/:id', requireMinRole('developer'), revokeApiKey);

module.exports = router;
