import { createOrderRequestSchema } from "@/contracts/api";
import { apiSuccess } from "@/lib/api-response";
import { apiError, HttpError, requireRole } from "@/lib/authorize";
import { isPrismaCode } from "@/lib/prisma-errors";
import { createOrderService } from "@/modules/orders/application/order-service";
import { OrderCreationPolicyError } from "@/modules/orders/application/order-creation-policy";
import { OrderUseCaseError } from "@/modules/orders/application/order-errors";
import { prismaOrderRepository } from "@/modules/orders/infrastructure/prisma-order-repository";
import { prismaOrderTransactionRunner } from "@/modules/orders/infrastructure/prisma-order-transaction";
import { orderPricingArithmetic } from "@/modules/orders/infrastructure/order-pricing-adapter";
import { serializeOrder } from "@/modules/orders/presentation/order-response";

const orders = createOrderService(prismaOrderRepository, prismaOrderTransactionRunner, orderPricingArithmetic);

function mapOrderError(error: unknown): unknown {
  if (isPrismaCode(error, "P2034")) return new HttpError(409, "ORDER_CONFLICT_RETRY");
  if (error instanceof OrderCreationPolicyError) {
    const status = error.code === "DUPLICATE_PRODUCT" ? 400 : error.code === "IDEMPOTENCY_KEY_CONFLICT" ? 409 : 429;
    return new HttpError(status, error.code);
  }
  if (error instanceof OrderUseCaseError) {
    switch (error.code) {
      case "RETAILER_STORE_INACTIVE": return new HttpError(403, error.code);
      case "INVALID_PRODUCT": return new HttpError(400, error.code);
      case "DAILY_SPEND_LIMIT_EXCEEDED": return new HttpError(422, error.code);
      case "REWARD_NOT_UNLOCKED": return new HttpError(422, "حوّل المكافآت المثبتة إلى رصيد شراء قبل استخدامها.");
      case "REWARD_BALANCE_CHANGED": return new HttpError(409, "رصيد الشراء تغيّر. راجع السلة وحاول مجددًا.");
    }
  }
  return error;
}

export async function POST(request: Request) {
  try {
    const session = await requireRole(["RETAILER"]);
    const input = createOrderRequestSchema.parse(await request.json());
    const result = await orders.createOrder(session.user.id, input);
    return apiSuccess({ order: serializeOrder(result.order), replayed: result.replayed }, { request, status: result.replayed ? 200 : 201 });
  } catch (error) { return apiError(mapOrderError(error), request); }
}

export async function GET(request: Request) {
  try {
    const session = await requireRole(["RETAILER", "ADMIN"]);
    const rows = await orders.listOrders(session.user.role as "RETAILER" | "ADMIN", session.user.id);
    return apiSuccess(rows.map(serializeOrder), { request });
  } catch (error) { return apiError(mapOrderError(error), request); }
}
