const db = require('../config/db');
const Product = require('../models/product.model');
const StockMovement = require('../models/stockMovement.model');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');

const escapeRegex = (val) => val.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');

/**
 * GET /api/v1/products
 * List products with category, price range, search, sorting, and pagination.
 */
const getProducts = asyncHandler(async (req, res) => {
  const {
    category,
    search,
    isActive,
    minPrice,
    maxPrice,
    sortBy = 'createdAt',
    order = 'desc',
    page = 1,
    limit = 20
  } = req.query;

  const filter = {};
  if (category) filter.category = category;
  if (typeof isActive === 'boolean') filter.isActive = isActive;

  if (minPrice !== undefined || maxPrice !== undefined) {
    filter.price = {};
    if (minPrice !== undefined) filter.price.$gte = minPrice;
    if (maxPrice !== undefined) filter.price.$lte = maxPrice;
  }

  if (search) {
    const safe = escapeRegex(search);
    filter.$or = [
      { name: { $regex: safe, $options: 'i' } },
      { sku: { $regex: safe, $options: 'i' } },
      { description: { $regex: safe, $options: 'i' } }
    ];
  }

  const sortDir = order === 'asc' ? 1 : -1;
  const skip = (page - 1) * limit;

  const [products, total] = await Promise.all([
    Product.find(filter).sort({ [sortBy]: sortDir }).skip(skip).limit(limit),
    Product.countDocuments(filter)
  ]);

  ApiResponse.ok(
    res,
    {
      products,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1
      }
    },
    'Products retrieved successfully'
  );
});

/**
 * GET /api/v1/products/alerts/low-stock
 * Retrieve active products at or below their low-stock alert threshold.
 */
const getLowStockAlerts = asyncHandler(async (_req, res) => {
  const alerts = await Product.findLowStockProducts();

  ApiResponse.ok(
    res,
    {
      count: alerts.length,
      products: alerts
    },
    'Low-stock alerts retrieved successfully'
  );
});

/**
 * GET /api/v1/products/:idOrSku
 * Retrieve product by MongoDB ObjectId or SKU code.
 */
const getProductByIdOrSku = asyncHandler(async (req, res) => {
  const product = await Product.findByIdOrSku(req.params.idOrSku);
  if (!product) {
    throw ApiError.notFound('Product not found');
  }

  ApiResponse.ok(res, { product }, 'Product retrieved successfully');
});

/**
 * POST /api/v1/products
 * Create a new product SKU in inventory.
 */
const createProduct = asyncHandler(async (req, res) => {
  const sku = req.body.sku.toUpperCase().trim();
  const existing = await Product.findOne({ sku }).select('_id').lean();
  if (existing) {
    throw ApiError.conflict(`Product with SKU "${sku}" already exists`);
  }

  const product = await Product.create({
    ...req.body,
    sku,
    createdBy: req.user._id
  });

  if (product.stockQuantity > 0) {
    await StockMovement.recordMovement({
      product: product._id,
      sku: product.sku,
      type: 'initial',
      quantityDelta: product.stockQuantity,
      previousStock: 0,
      newStock: product.stockQuantity,
      previousReserved: 0,
      newReserved: 0,
      reason: 'Initial inventory creation',
      performedBy: req.user._id
    });
  }

  ApiResponse.created(res, { product }, 'Product created successfully');
});

/**
 * PATCH /api/v1/products/:id
 * Update product metadata, pricing, or low-stock threshold.
 */
const updateProduct = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);
  if (!product) {
    throw ApiError.notFound('Product not found');
  }

  const updatable = [
    'name',
    'description',
    'category',
    'price',
    'costPrice',
    'lowStockThreshold',
    'warehouseLocation',
    'isActive'
  ];

  for (const field of updatable) {
    if (req.body[field] !== undefined) {
      product[field] = req.body[field];
    }
  }

  await product.save();
  ApiResponse.ok(res, { product }, 'Product updated successfully');
});

/**
 * PATCH /api/v1/products/:id/stock
 * Adjust physical stock quantity by delta (positive = restock, negative = deduction).
 */
const adjustProductStock = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);
  if (!product) {
    throw ApiError.notFound('Product not found');
  }

  const previousStock = product.stockQuantity;
  try {
    product.adjustStock(req.body.delta);
  } catch (err) {
    throw ApiError.badRequest(err.message);
  }

  await product.save();

  await StockMovement.recordMovement({
    product: product._id,
    sku: product.sku,
    type: req.body.delta > 0 ? 'restock' : 'adjustment',
    quantityDelta: req.body.delta,
    previousStock,
    newStock: product.stockQuantity,
    previousReserved: product.reservedQuantity || 0,
    newReserved: product.reservedQuantity || 0,
    reason: req.body.reason || 'Manual stock adjustment',
    performedBy: req.user._id
  });

  ApiResponse.ok(
    res,
    {
      product,
      adjustment: {
        delta: req.body.delta,
        reason: req.body.reason || '',
        newStockQuantity: product.stockQuantity,
        availableQuantity: product.availableQuantity,
        stockStatus: product.stockStatus
      }
    },
    'Product stock adjusted successfully'
  );
});

/**
 * DELETE /api/v1/products/:id
 * Delete a product SKU (Admin only).
 */
const deleteProduct = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);
  if (!product) {
    throw ApiError.notFound('Product not found');
  }

  await Product.deleteOne({ _id: product._id });
  ApiResponse.ok(res, { id: product._id }, 'Product deleted successfully');
});

/**
 * POST /api/v1/products/restock/batch
 * Atomically restocks multiple SKUs inside a single ACID transaction
 * and writes `restock` audit trail entries.
 */
const batchRestockProducts = asyncHandler(async (req, res) => {
  const { items, reason: batchReason = 'Batch purchase order restock' } = req.body;

  const updatedProducts = await db.withTransaction(async (session) => {
    const results = [];

    for (const entry of items) {
      const identifier = entry.productId || entry.sku;
      const query = Product.findByIdOrSku(identifier);
      const product =
        query && typeof query.session === 'function' && session ? await query.session(session) : await query;

      if (!product) {
        throw ApiError.notFound(`Product not found for "${identifier}"`);
      }

      const previousStock = product.stockQuantity;
      product.adjustStock(entry.quantity);
      await product.save(session ? { session } : undefined);

      await StockMovement.recordMovement(
        {
          product: product._id,
          sku: product.sku,
          type: 'restock',
          quantityDelta: entry.quantity,
          previousStock,
          newStock: product.stockQuantity,
          previousReserved: product.reservedQuantity || 0,
          newReserved: product.reservedQuantity || 0,
          reason: entry.reason || batchReason,
          performedBy: req.user._id
        },
        session
      );

      results.push({
        productId: product._id,
        sku: product.sku,
        previousStock,
        newStock: product.stockQuantity,
        stockStatus: product.stockStatus
      });
    }

    return results;
  });

  ApiResponse.ok(
    res,
    { restockedCount: updatedProducts.length, items: updatedProducts },
    'Batch restock completed successfully'
  );
});

/**
 * GET /api/v1/products/movements/audit
 * Lists inventory audit trail movements with filtering and pagination.
 */
const getStockMovements = asyncHandler(async (req, res) => {
  const { productId, sku, type, referenceOrder, page = 1, limit = 20 } = req.query;

  const filter = {};
  if (productId) filter.product = productId;
  if (sku) filter.sku = sku.toUpperCase().trim();
  if (type) filter.type = type;
  if (referenceOrder) filter.referenceOrder = referenceOrder;

  const skip = (page - 1) * limit;
  const [movements, total] = await Promise.all([
    StockMovement.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('product', 'name sku')
      .populate('performedBy', 'name email role'),
    StockMovement.countDocuments(filter)
  ]);

  ApiResponse.ok(
    res,
    {
      movements,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1
      }
    },
    'Stock movement audit log retrieved successfully'
  );
});

module.exports = {
  getProducts,
  getLowStockAlerts,
  getProductByIdOrSku,
  createProduct,
  updateProduct,
  adjustProductStock,
  deleteProduct,
  batchRestockProducts,
  getStockMovements
};
