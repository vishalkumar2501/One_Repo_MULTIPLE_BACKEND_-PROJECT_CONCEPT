const db = require('../config/db');
const Asset = require('../models/asset.model');
const License = require('../models/license.model');
const User = require('../models/user.model');
const AuditLog = require('../models/auditLog.model');
const ApiError = require('../utils/apiError');

const resolveInSession = async (query, session) => {
  if (query && typeof query.session === 'function' && session) {
    return query.session(session);
  }
  return query;
};

/**
 * Assigns an available hardware asset to an active employee inside an ACID transaction.
 */
const assignAssetToEmployee = async ({ assetId, employeeId, reason, performedBy }) => {
  return db.withTransaction(async (session) => {
    const [asset, employee] = await Promise.all([
      resolveInSession(Asset.findById(assetId), session),
      resolveInSession(User.findById(employeeId), session)
    ]);

    if (!asset) {
      throw ApiError.notFound('Asset not found');
    }
    if (!employee || !employee.isActive) {
      throw ApiError.notFound('Active target employee not found');
    }
    if (!asset.canAssign()) {
      throw ApiError.conflict(`Asset "${asset.assetTag}" is currently "${asset.status}" and cannot be assigned`);
    }

    const previousStatus = asset.status;
    asset.status = 'assigned';
    asset.assignedTo = employee._id;
    asset.assignedAt = new Date();
    await asset.save(session ? { session } : undefined);

    await AuditLog.record(
      {
        entityType: 'asset',
        entityId: asset._id,
        entityTag: asset.assetTag,
        action: 'assigned',
        previousStatus,
        newStatus: 'assigned',
        targetUser: employee._id,
        performedBy,
        reason: reason || `Assigned to ${employee.name}`
      },
      session
    );

    return asset;
  });
};

/**
 * Returns an assigned asset from an employee back to inventory or maintenance.
 */
const returnAssetFromEmployee = async ({ assetId, nextStatus = 'available', reason, performedBy }) => {
  if (!['available', 'maintenance'].includes(nextStatus)) {
    throw ApiError.badRequest('Returned asset status must be "available" or "maintenance"');
  }

  return db.withTransaction(async (session) => {
    const asset = await resolveInSession(Asset.findById(assetId), session);
    if (!asset) {
      throw ApiError.notFound('Asset not found');
    }
    if (asset.status !== 'assigned' || !asset.assignedTo) {
      throw ApiError.badRequest(`Asset "${asset.assetTag}" is not currently assigned`);
    }

    const previousHolder = asset.assignedTo;
    const previousStatus = asset.status;

    asset.status = nextStatus;
    asset.assignedTo = null;
    asset.assignedAt = null;
    await asset.save(session ? { session } : undefined);

    await AuditLog.record(
      {
        entityType: 'asset',
        entityId: asset._id,
        entityTag: asset.assetTag,
        action: 'returned',
        previousStatus,
        newStatus: nextStatus,
        targetUser: previousHolder,
        performedBy,
        reason: reason || 'Returned to IT inventory'
      },
      session
    );

    return asset;
  });
};

const STATE_ACTION_MAP = {
  maintenance: 'maintenance_started',
  available: 'maintenance_completed',
  retired: 'retired',
  lost: 'lost',
  disposed: 'disposed'
};

/**
 * Transitions an unassigned asset across maintenance / retired / lost / disposed states.
 */
const transitionAssetStatus = async ({ assetId, nextStatus, reason, performedBy }) => {
  if (!STATE_ACTION_MAP[nextStatus]) {
    throw ApiError.badRequest(`Unsupported lifecycle status transition: "${nextStatus}"`);
  }

  return db.withTransaction(async (session) => {
    const asset = await resolveInSession(Asset.findById(assetId), session);
    if (!asset) {
      throw ApiError.notFound('Asset not found');
    }
    if (asset.status === 'assigned') {
      throw ApiError.conflict('Return the assigned asset before transitioning its lifecycle status');
    }
    if (asset.status === 'disposed') {
      throw ApiError.badRequest('Disposed assets cannot transition further');
    }

    const previousStatus = asset.status;
    asset.status = nextStatus;
    await asset.save(session ? { session } : undefined);

    await AuditLog.record(
      {
        entityType: 'asset',
        entityId: asset._id,
        entityTag: asset.assetTag,
        action: STATE_ACTION_MAP[nextStatus],
        previousStatus,
        newStatus: nextStatus,
        performedBy,
        reason: reason || `Lifecycle updated to ${nextStatus}`
      },
      session
    );

    return asset;
  });
};

/**
 * Atomically assigns a software license seat to an active employee.
 */
const assignLicenseSeat = async ({ licenseId, employeeId, reason, performedBy }) => {
  return db.withTransaction(async (session) => {
    const [licenseDoc, employee] = await Promise.all([
      resolveInSession(License.findById(licenseId), session),
      resolveInSession(User.findById(employeeId), session)
    ]);

    if (!licenseDoc) {
      throw ApiError.notFound('Software license not found');
    }
    if (!employee || !employee.isActive) {
      throw ApiError.notFound('Active target employee not found');
    }
    if (licenseDoc.hasUserSeat(employee._id)) {
      throw ApiError.conflict('Employee already holds a seat on this license');
    }

    const updated = await License.assignSeatAtomic(licenseDoc._id, employee._id, session);
    if (!updated) {
      throw ApiError.conflict(
        `No available seats or license "${licenseDoc.licenseCode}" is inactive/expired`
      );
    }

    await AuditLog.record(
      {
        entityType: 'license',
        entityId: updated._id,
        entityTag: updated.licenseCode,
        action: 'license_assigned',
        targetUser: employee._id,
        performedBy,
        reason: reason || `Seat assigned to ${employee.name}`
      },
      session
    );

    return updated;
  });
};

/**
 * Atomically revokes a software license seat from an employee.
 */
const revokeLicenseSeat = async ({ licenseId, employeeId, reason, performedBy }) => {
  return db.withTransaction(async (session) => {
    const updated = await License.revokeSeatAtomic(licenseId, employeeId, session);
    if (!updated) {
      throw ApiError.notFound('License or employee seat assignment not found');
    }

    await AuditLog.record(
      {
        entityType: 'license',
        entityId: updated._id,
        entityTag: updated.licenseCode,
        action: 'license_revoked',
        targetUser: employeeId,
        performedBy,
        reason: reason || 'License seat revoked'
      },
      session
    );

    return updated;
  });
};

/**
 * Computes portfolio-wide equipment valuation (purchase cost + current depreciated book value)
 * and software license utilization metrics.
 */
const getPortfolioAnalytics = async () => {
  const [assets, licenseSummary] = await Promise.all([
    Asset.find({ status: { $ne: 'disposed' } }),
    License.aggregate([
      { $match: { isActive: true } },
      {
        $group: {
          _id: null,
          totalLicenses: { $sum: 1 },
          totalSeats: { $sum: '$totalSeats' },
          usedSeats: { $sum: { $size: '$assignedSeats' } },
          totalAnnualCost: { $sum: '$annualCost' }
        }
      }
    ])
  ]);

  let totalPurchaseValue = 0;
  let totalCurrentBookValue = 0;
  const byCategory = {};
  const byStatus = {};

  for (const asset of assets) {
    const dep = asset.computeDepreciation();
    totalPurchaseValue += asset.purchasePrice || 0;
    totalCurrentBookValue += dep.currentBookValue || 0;

    byCategory[asset.category] = (byCategory[asset.category] || 0) + 1;
    byStatus[asset.status] = (byStatus[asset.status] || 0) + 1;
  }

  const lic = (licenseSummary && licenseSummary[0]) || {
    totalLicenses: 0,
    totalSeats: 0,
    usedSeats: 0,
    totalAnnualCost: 0
  };

  return {
    hardware: {
      totalAssets: assets.length,
      totalPurchaseValue: Math.round(totalPurchaseValue * 100) / 100,
      totalCurrentBookValue: Math.round(totalCurrentBookValue * 100) / 100,
      totalAccumulatedDepreciation:
        Math.round((totalPurchaseValue - totalCurrentBookValue) * 100) / 100,
      byCategory,
      byStatus
    },
    software: {
      totalLicenses: lic.totalLicenses || 0,
      totalSeats: lic.totalSeats || 0,
      usedSeats: lic.usedSeats || 0,
      availableSeats: Math.max(0, (lic.totalSeats || 0) - (lic.usedSeats || 0)),
      totalAnnualCost: Math.round((lic.totalAnnualCost || 0) * 100) / 100
    }
  };
};

module.exports = {
  assignAssetToEmployee,
  returnAssetFromEmployee,
  transitionAssetStatus,
  assignLicenseSeat,
  revokeLicenseSeat,
  getPortfolioAnalytics
};
