const Organization = require('../models/organization.model');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');

/**
 * Multi-tenant isolation middleware.
 * Resolves the target organization from `X-Organization-Id` header, route param `orgId`,
 * or query/body `organizationId`, verifies active status and tenant membership,
 * and enforces minimum tenant role unless the user is a platform `super_admin`.
 */
const requireTenant = (minTenantRole = 'member') =>
  asyncHandler(async (req, _res, next) => {
    if (!req.user) {
      throw ApiError.unauthorized('Authentication required');
    }

    const orgId =
      req.headers['x-organization-id'] ||
      req.params.orgId ||
      req.query.organizationId ||
      (req.body && req.body.organizationId);

    if (!orgId) {
      throw ApiError.badRequest('Tenant context required. Provide X-Organization-Id header or organizationId.');
    }

    const organization = await Organization.findById(orgId);
    if (!organization || !organization.isActive) {
      throw ApiError.notFound('Organization tenant not found or inactive');
    }

    if (req.user.role !== 'super_admin') {
      const memberRole = organization.getMemberRole(req.user.id);
      if (!memberRole) {
        throw ApiError.forbidden('Tenant isolation violation: you do not belong to this organization');
      }
      if (!organization.hasMinTenantRole(req.user.id, minTenantRole)) {
        throw ApiError.forbidden(`Insufficient tenant permissions. Minimum tenant role: ${minTenantRole}`);
      }
      req.tenantRole = memberRole;
    } else {
      req.tenantRole = 'org_admin';
    }

    req.organization = organization;
    req.tenantId = organization._id.toString();
    next();
  });

module.exports = {
  requireTenant
};
