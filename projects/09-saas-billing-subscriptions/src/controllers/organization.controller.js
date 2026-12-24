const ApiResponse = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');
const subscriptionService = require('../services/subscription.service');

const createOrganization = asyncHandler(async (req, res) => {
  const organization = await subscriptionService.createOrganization(req.user.id, req.body);
  ApiResponse.created(res, { organization }, 'Organization tenant created successfully');
});

const listMyOrganizations = asyncHandler(async (req, res) => {
  const organizations = await subscriptionService.listUserOrganizations(req.user.id);
  ApiResponse.ok(res, { organizations, count: organizations.length }, 'Organizations retrieved');
});

const getOrganization = asyncHandler(async (req, res) => {
  ApiResponse.ok(
    res,
    { organization: req.organization, yourTenantRole: req.tenantRole },
    'Organization details retrieved'
  );
});

const addMember = asyncHandler(async (req, res) => {
  const organization = await subscriptionService.addOrganizationMember(req.organization, req.body);
  ApiResponse.ok(res, { organization }, 'Organization member updated');
});

module.exports = {
  createOrganization,
  listMyOrganizations,
  getOrganization,
  addMember
};
