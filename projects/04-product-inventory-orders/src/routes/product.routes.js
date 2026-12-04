const express = require('express');
const router = express.Router();
const {
  getProducts,
  getLowStockAlerts,
  getProductByIdOrSku,
  createProduct,
  updateProduct,
  adjustProductStock,
  deleteProduct,
  batchRestockProducts,
  getStockMovements
} = require('../controllers/product.controller');
const { authenticate, authorize, requireMinRole } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  productIdParamSchema,
  createProductSchema,
  updateProductSchema,
  adjustStockSchema,
  queryProductsSchema,
  batchRestockSchema,
  queryMovementsSchema
} = require('../validations/product.validation');

// Dedicated static routes precede :idOrSku
router.get('/alerts/low-stock', authenticate, requireMinRole('warehouse_staff'), getLowStockAlerts);
router.get(
  '/movements/audit',
  authenticate,
  requireMinRole('warehouse_staff'),
  validate({ query: queryMovementsSchema }),
  getStockMovements
);
router.post(
  '/restock/batch',
  authenticate,
  requireMinRole('manager'),
  validate({ body: batchRestockSchema }),
  batchRestockProducts
);

// Public catalog reads
router.get('/', validate({ query: queryProductsSchema }), getProducts);
router.get('/:idOrSku', getProductByIdOrSku);

// Staff / Manager / Admin inventory management
router.post(
  '/',
  authenticate,
  requireMinRole('warehouse_staff'),
  validate({ body: createProductSchema }),
  createProduct
);

router.patch(
  '/:id',
  authenticate,
  requireMinRole('manager'),
  validate({ params: productIdParamSchema, body: updateProductSchema }),
  updateProduct
);

router.patch(
  '/:id/stock',
  authenticate,
  requireMinRole('warehouse_staff'),
  validate({ params: productIdParamSchema, body: adjustStockSchema }),
  adjustProductStock
);

router.delete(
  '/:id',
  authenticate,
  authorize('admin'),
  validate({ params: productIdParamSchema }),
  deleteProduct
);

module.exports = router;
