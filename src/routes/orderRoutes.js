import express from 'express';

import {
  createOrder,
  getOrders,
  getMyOrders,
  updateOrderStatus,
  getOrderById,
  getRegisteredCustomers,
  getAdminReports,
  getAdminStockSummary,
  cancelCustomerOrder
} from '../controllers/orderController.js';

import verifyToken, {
  authorizeRoles,
  optionalVerifyToken
} from '../middleware/verifyToken.js';

const router = express.Router();

// Customer: Place order with or without login
router.post('/', optionalVerifyToken, createOrder);

// Admin: Get all orders
router.get(
  '/admin',
  verifyToken,
  authorizeRoles('ADMIN'),
  getOrders
);

// Admin: Get reports
router.get(
  '/admin/reports',
  verifyToken,
  authorizeRoles('ADMIN'),
  getAdminReports
);

// Admin: Registered customers
router.get(
  '/admin/registered-customers',
  verifyToken,
  authorizeRoles('ADMIN'),
  getRegisteredCustomers
);

// Customer: Get logged-in customer orders
router.get(
  '/my-orders',
  verifyToken,
  getMyOrders
);

// Customer: Cancel order (only Confirmed orders)
router.put(
  '/:orderId/cancel',
  verifyToken,
  authorizeRoles('CUSTOMER'),
  cancelCustomerOrder
);

// Admin: Update order status
router.put(
  '/:orderId/status',
  verifyToken,
  authorizeRoles('ADMIN'),
  updateOrderStatus
);

// View single order
router.get(
  '/:orderId',
  verifyToken,
  getOrderById
);

// Admin: Get stock summary
router.get(
  '/admin/stock-summary',
  verifyToken,
  authorizeRoles('ADMIN'),
  getAdminStockSummary
);

export default router;