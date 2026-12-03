const express = require('express');
const router = express.Router();
const {
  createOrder,
  getOrders,
  getOrderById,
  transitionOrderStatus,
  cancelOrRefundOrder
} = require('../controllers/order.controller');
const { authenticate, requireMinRole } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  orderIdParamSchema,
  createOrderSchema,
  transitionOrderSchema,
  cancelOrderSchema,
  queryOrdersSchema
} = require('../validations/order.validation');

router.use(authenticate);

router.get('/', validate({ query: queryOrdersSchema }), getOrders);
router.post('/', validate({ body: createOrderSchema }), createOrder);
router.get('/:id', validate({ params: orderIdParamSchema }), getOrderById);

router.patch(
  '/:id/status',
  requireMinRole('warehouse_staff'),
  validate({ params: orderIdParamSchema, body: transitionOrderSchema }),
  transitionOrderStatus
);

router.post(
  '/:id/cancel',
  validate({ params: orderIdParamSchema, body: cancelOrderSchema }),
  cancelOrRefundOrder
);

module.exports = router;
