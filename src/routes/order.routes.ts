import { Router } from 'express';
import { OrderController } from '../controllers/order.controller';

const router = Router();
const orderController = new OrderController();

/**
 * POST /api/orders
 * Create a new order (checkout)
 *
 * Request body:
 * {
 *   "items": [
 *     { "productId": 1, "quantity": 2 },
 *     { "productId": 2, "quantity": 1 }
 *   ]
 * }
 *
 * Response: 201 Created
 * {
 *   "success": true,
 *   "data": {
 *     "id": 1,
 *     "totalAmount": 250000,
 *     "status": "PENDING",
 *     "createdAt": "2026-08-15T10:00:00Z",
 *     "items": [
 *       {
 *         "productId": 1,
 *         "productName": "Product A",
 *         "quantity": 2,
 *         "unitPrice": 100000,
 *         "subtotal": 200000
 *       }
 *     ]
 *   }
 * }
 */
router.post('/', orderController.createOrder);

/**
 * GET /api/orders/:id
 * Get order details by ID
 *
 * Response: 200 OK
 * {
 *   "success": true,
 *   "data": {
 *     "id": 1,
 *     "totalAmount": 250000,
 *     "status": "PENDING",
 *     "createdAt": "2026-08-15T10:00:00Z",
 *     "items": [
 *       {
 *         "productId": 1,
 *         "productName": "Product A",
 *         "quantity": 2,
 *         "unitPrice": 100000,
 *         "subtotal": 200000
 *       }
 *     ]
 *   }
 * }
 *
 * Response: 404 Not Found
 * {
 *   "success": false,
 *   "message": "Order not found"
 * }
 */
router.get('/:id', orderController.getOrder);

export default router;
