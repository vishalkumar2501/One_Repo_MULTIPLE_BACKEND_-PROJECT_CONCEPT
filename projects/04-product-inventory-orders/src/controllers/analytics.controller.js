const Product = require('../models/product.model');
const Order = require('../models/order.model');
const ApiResponse = require('../utils/apiResponse');
const asyncHandler = require('../utils/asyncHandler');

/**
 * GET /api/v1/analytics/inventory
 * Aggregates inventory valuation (retail & cost), unit counts, low-stock counts,
 * and per-category breakdown using MongoDB $facet pipeline.
 */
const getInventoryValuation = asyncHandler(async (_req, res) => {
  const [result] = await Product.aggregate([
    { $match: { isActive: true } },
    {
      $facet: {
        summary: [
          {
            $group: {
              _id: null,
              totalSkus: { $sum: 1 },
              totalPhysicalUnits: { $sum: '$stockQuantity' },
              totalReservedUnits: { $sum: '$reservedQuantity' },
              totalRetailValue: { $sum: { $multiply: ['$price', '$stockQuantity'] } },
              totalCostValue: { $sum: { $multiply: ['$costPrice', '$stockQuantity'] } },
              lowStockCount: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $gt: [{ $subtract: ['$stockQuantity', '$reservedQuantity'] }, 0] },
                        {
                          $lte: [
                            { $subtract: ['$stockQuantity', '$reservedQuantity'] },
                            '$lowStockThreshold'
                          ]
                        }
                      ]
                    },
                    1,
                    0
                  ]
                }
              },
              outOfStockCount: {
                $sum: {
                  $cond: [
                    { $lte: [{ $subtract: ['$stockQuantity', '$reservedQuantity'] }, 0] },
                    1,
                    0
                  ]
                }
              }
            }
          }
        ],
        byCategory: [
          {
            $group: {
              _id: '$category',
              skuCount: { $sum: 1 },
              totalUnits: { $sum: '$stockQuantity' },
              retailValue: { $sum: { $multiply: ['$price', '$stockQuantity'] } }
            }
          },
          { $sort: { retailValue: -1 } }
        ]
      }
    }
  ]);

  const summary = (result && result.summary && result.summary[0]) || {
    totalSkus: 0,
    totalPhysicalUnits: 0,
    totalReservedUnits: 0,
    totalRetailValue: 0,
    totalCostValue: 0,
    lowStockCount: 0,
    outOfStockCount: 0
  };

  const totalAvailableUnits = Math.max(
    0,
    (summary.totalPhysicalUnits || 0) - (summary.totalReservedUnits || 0)
  );

  ApiResponse.ok(
    res,
    {
      summary: {
        totalSkus: summary.totalSkus || 0,
        totalPhysicalUnits: summary.totalPhysicalUnits || 0,
        totalReservedUnits: summary.totalReservedUnits || 0,
        totalAvailableUnits,
        totalRetailValue: Math.round((summary.totalRetailValue || 0) * 100) / 100,
        totalCostValue: Math.round((summary.totalCostValue || 0) * 100) / 100,
        lowStockCount: summary.lowStockCount || 0,
        outOfStockCount: summary.outOfStockCount || 0
      },
      byCategory: (result && result.byCategory) || []
    },
    'Inventory valuation analytics retrieved successfully'
  );
});

/**
 * GET /api/v1/analytics/orders
 * Returns sales KPIs, revenue by order status, and top-selling SKUs.
 */
const getOrderAnalytics = asyncHandler(async (_req, res) => {
  const [sales, topSkus] = await Promise.all([
    Order.getSalesAnalytics(),
    Order.aggregate([
      { $match: { status: { $nin: ['cancelled', 'refunded'] } } },
      { $unwind: '$items' },
      {
        $group: {
          _id: '$items.sku',
          name: { $first: '$items.name' },
          unitsSold: { $sum: '$items.quantity' },
          revenue: { $sum: '$items.subtotal' }
        }
      },
      { $sort: { unitsSold: -1 } },
      { $limit: 10 }
    ])
  ]);

  ApiResponse.ok(
    res,
    {
      ...sales,
      topSellingSkus: topSkus
    },
    'Order sales analytics retrieved successfully'
  );
});

module.exports = {
  getInventoryValuation,
  getOrderAnalytics
};
