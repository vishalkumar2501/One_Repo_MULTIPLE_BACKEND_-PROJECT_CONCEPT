const Product = require('../models/product.model');
const StockMovement = require('../models/stockMovement.model');
const inventoryService = require('../services/inventory.service');
const ApiResponse = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');
const { escapeRegex, buildPagination } = require('../utils/queryHelpers');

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
      pagination: buildPagination(total, page, limit)
    },
    'Products retrieved successfully'
  );
});

const getLowStockAlerts = asyncHandler(async (_req, res) => {
  const alerts = await Product.findLowStockProducts();

  ApiResponse.ok(
    res,
    { count: alerts.length, products: alerts },
    'Low-stock alerts retrieved successfully'
  );
});

const getProductByIdOrSku = asyncHandler(async (req, res) => {
  const product = await Product.findByIdOrSku(req.params.idOrSku);
  if (!product) {
    throw ApiError.notFound('Product not found');
  }

  ApiResponse.ok(res, { product }, 'Product retrieved successfully');
});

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
    await inventoryService.logMovement({
      product,
      type: 'initial',
      quantityDelta: product.stockQuantity,
      previousStock: 0,
      previousReserved: 0,
      reason: 'Initial inventory creation',
      performedBy: req.user._id
    });
  }

  ApiResponse.created(res, { product }, 'Product created successfully');
});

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

const adjustProductStock = asyncHandler(async (req, res) => {
  const product = await inventoryService.adjustSingleProductStock({
    productId: req.params.id,
    delta: req.body.delta,
    reason: req.body.reason,
    userId: req.user._id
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

const deleteProduct = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);
  if (!product) {
    throw ApiError.notFound('Product not found');
  }

  await Product.deleteOne({ _id: product._id });
  ApiResponse.ok(res, { id: product._id }, 'Product deleted successfully');
});

const batchRestockProducts = asyncHandler(async (req, res) => {
  const updatedProducts = await inventoryService.batchRestockInTransaction({
    items: req.body.items,
    batchReason: req.body.reason,
    userId: req.user._id
  });

  ApiResponse.ok(
    res,
    { restockedCount: updatedProducts.length, items: updatedProducts },
    'Batch restock completed successfully'
  );
});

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
      pagination: buildPagination(total, page, limit)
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
