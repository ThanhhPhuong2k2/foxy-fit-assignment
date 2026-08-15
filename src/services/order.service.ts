import { StatusCodes } from 'http-status-codes';
import { Prisma } from '@prisma/client';
import { getPrisma } from '../lib/prisma';
import logger from '../logger';
import { AppError } from '../middlewares/error.middleware';
import { CreateOrderRequest, OrderItemResponse, OrderResponse } from '../types/order';

type ProductDetail = { name: string; price: bigint };
type ProductDetailsMap = Map<number, ProductDetail>;

export class OrderService {
  private prisma = getPrisma();

  async createOrder(req: CreateOrderRequest): Promise<OrderResponse> {
    this.validateOrderRequest(req);

    try {
      const result = await this.prisma.$transaction(
        (tx) => this.createOrderInTransaction(tx, req),
        { isolationLevel: 'Serializable', maxWait: 5000, timeout: 30000 },
      );

      return this.buildOrderResponse(req, result);
    } catch (error) {
      throw this.toAppError(error);
    }
  }

  async getOrderById(orderId: number): Promise<OrderResponse> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: { include: { product: true } } },
    });

    if (!order) {
      throw new AppError(StatusCodes.NOT_FOUND, 'Order not found');
    }

    const items: OrderItemResponse[] = order.items.map((item) => ({
      productId: item.productId,
      productName: item.product.name,
      quantity: item.quantity,
      unitPrice: Number(item.unitPrice) / 100,
      subtotal: Number(item.subtotal) / 100,
    }));

    return {
      id: order.id,
      totalAmount: Number(order.totalAmount) / 100,
      status: order.status,
      createdAt: order.createdAt.toISOString(),
      items,
    };
  }

  // ── Input validation ────────────────────────────────────────

  private validateOrderRequest(req: CreateOrderRequest): void {
    if (!req.items || req.items.length === 0) {
      throw new AppError(StatusCodes.BAD_REQUEST, 'Order must contain at least one item');
    }

    const productIds = req.items.map((item) => item.productId);
    if (new Set(productIds).size !== productIds.length) {
      throw new AppError(StatusCodes.BAD_REQUEST, 'Duplicate product IDs in order');
    }

    for (const item of req.items) {
      if (item.quantity <= 0 || !Number.isInteger(item.quantity)) {
        throw new AppError(
          StatusCodes.BAD_REQUEST,
          `Invalid quantity for product ${item.productId}`,
        );
      }
    }
  }

  // ── Transaction body ────────────────────────────────────────

  private async createOrderInTransaction(tx: Prisma.TransactionClient, req: CreateOrderRequest) {
    const productIds = req.items.map((item) => item.productId);

    await this.lockAndValidateStock(tx, productIds, req);
    const productDetailsMap = await this.getProductDetails(tx, productIds);
    const totalAmount = this.calculateTotal(req, productDetailsMap);

    const order = await tx.order.create({
      data: { totalAmount, status: 'PENDING' },
    });

    const orderItems = await this.createOrderItems(tx, order.id, req, productDetailsMap);
    await this.decrementStock(tx, req);

    logger.info('Order created successfully', {
      orderId: order.id,
      totalAmount: totalAmount.toString(),
      itemsCount: orderItems.length,
    });

    return { order, orderItems, productDetailsMap };
  }

  private async lockAndValidateStock(
    tx: Prisma.TransactionClient,
    productIds: number[],
    req: CreateOrderRequest,
  ): Promise<void> {
    // FOR UPDATE locks the rows so concurrent checkouts can't oversell stock.
    const products = await tx.$queryRaw<Array<{ id: number; stock: number }>>`
      SELECT id, stock FROM "Product" WHERE id = ANY(${productIds}::int[]) FOR UPDATE
    `;
    const stockMap = new Map(products.map((p) => [p.id, p.stock]));

    for (const id of productIds) {
      if (!stockMap.has(id)) {
        throw new AppError(StatusCodes.NOT_FOUND, `Product ${id} not found`);
      }
    }

    for (const item of req.items) {
      const availableStock = stockMap.get(item.productId) ?? 0;
      if (availableStock < item.quantity) {
        throw new AppError(
          StatusCodes.BAD_REQUEST,
          `Insufficient stock for product ${item.productId}. Available: ${availableStock}, Requested: ${item.quantity}`,
        );
      }
    }
  }

  private async getProductDetails(
    tx: Prisma.TransactionClient,
    productIds: number[],
  ): Promise<ProductDetailsMap> {
    const productDetails = await tx.product.findMany({ where: { id: { in: productIds } } });
    return new Map(productDetails.map((p) => [p.id, { name: p.name, price: p.price }]));
  }

  private calculateTotal(req: CreateOrderRequest, productDetailsMap: ProductDetailsMap): bigint {
    let totalAmount = BigInt(0);
    for (const item of req.items) {
      const product = this.requireProduct(productDetailsMap, item.productId);
      totalAmount += BigInt(item.quantity) * product.price;
    }
    return totalAmount;
  }

  private async createOrderItems(
    tx: Prisma.TransactionClient,
    orderId: number,
    req: CreateOrderRequest,
    productDetailsMap: ProductDetailsMap,
  ) {
    return Promise.all(
      req.items.map((item) => {
        const product = this.requireProduct(productDetailsMap, item.productId);
        const unitPrice = product.price;
        const subtotal = BigInt(item.quantity) * unitPrice;

        return tx.orderItem.create({
          data: {
            orderId,
            productId: item.productId,
            quantity: item.quantity,
            unitPrice,
            subtotal,
          },
        });
      }),
    );
  }

  private async decrementStock(tx: Prisma.TransactionClient, req: CreateOrderRequest) {
    for (const item of req.items) {
      await tx.product.update({
        where: { id: item.productId },
        data: { stock: { decrement: item.quantity } },
      });
    }
  }

  private requireProduct(map: ProductDetailsMap, productId: number): ProductDetail {
    const product = map.get(productId);
    if (!product) {
      throw new AppError(StatusCodes.NOT_FOUND, `Product ${productId} not found`);
    }
    return product;
  }

  // ── Response formatting ─────────────────────────────────────

  private buildOrderResponse(
    req: CreateOrderRequest,
    result: Awaited<ReturnType<OrderService['createOrderInTransaction']>>,
  ): OrderResponse {
    const orderItemsResponse: OrderItemResponse[] = [];
    let responseTotal = 0;

    for (let i = 0; i < req.items.length; i++) {
      const item = req.items[i];
      const orderItem = result.orderItems[i];
      const product = this.requireProduct(result.productDetailsMap, item.productId);

      const subtotal = Number(orderItem.subtotal);

      orderItemsResponse.push({
        productId: item.productId,
        productName: product.name,
        quantity: item.quantity,
        unitPrice: Number(orderItem.unitPrice) / 100, // cents -> decimal
        subtotal: subtotal / 100,
      });

      responseTotal += subtotal;
    }

    return {
      id: result.order.id,
      totalAmount: responseTotal / 100,
      status: result.order.status,
      createdAt: result.order.createdAt.toISOString(),
      items: orderItemsResponse,
    };
  }

  // ── Error handling ──────────────────────────────────────────

  private toAppError(error: unknown): AppError {
    if (error instanceof AppError) {
      return error;
    }

    logger.error('Failed to create order', {
      error: error instanceof Error ? error.message : String(error),
    });

    if ((error as any)?.code === 'P2034') {
      return new AppError(StatusCodes.CONFLICT, 'Concurrent checkout detected. Please retry.');
    }

    return new AppError(StatusCodes.INTERNAL_SERVER_ERROR, 'Failed to create order');
  }
}
