import { Request, Response, NextFunction } from 'express';
import { StatusCodes } from 'http-status-codes';
import logger from '../logger';
import { OrderService } from '../services/order.service';
import { AppError } from '../middlewares/error.middleware';
import { createOrderSchema, getOrderSchema } from '../schemas/order.schema';
import { CreateOrderRequest, ApiResponse, OrderResponse } from '../types/order';

export class OrderController {
  private orderService: OrderService;

  constructor() {
    this.orderService = new OrderService();
  }

  /**
   * POST /api/orders
   * Create a new order (checkout)
   */
  createOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { error, value } = createOrderSchema.validate(req.body);

      if (error) {
        throw new AppError(StatusCodes.BAD_REQUEST, error.details[0].message);
      }

      logger.info('Creating order', { items: value.items.length });

      const order = await this.orderService.createOrder(value as CreateOrderRequest);

      const response: ApiResponse<OrderResponse> = {
        success: true,
        data: order,
      };

      res.status(StatusCodes.CREATED).json(response);
    } catch (error) {
      next(error);
    }
  };

  /**
   * GET /api/orders/:id
   * Get order details by ID
   */
  getOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { error, value } = getOrderSchema.validate({
        id: parseInt(req.params.id, 10),
      });

      if (error) {
        throw new AppError(StatusCodes.BAD_REQUEST, 'Invalid order ID');
      }

      logger.info('Fetching order', { orderId: value.id });

      const order = await this.orderService.getOrderById(value.id);

      const response: ApiResponse<OrderResponse> = {
        success: true,
        data: order,
      };

      res.status(StatusCodes.OK).json(response);
    } catch (error) {
      next(error);
    }
  };
}
