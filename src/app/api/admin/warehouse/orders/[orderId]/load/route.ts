import { randomUUID } from "node:crypto";
import { apiSuccess } from "@/lib/api-response";
import { apiError, HttpError, requireRole } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { isPrismaCode, withTransactionRetry } from "@/lib/prisma-errors";
import { incrementStockBalance } from "@/lib/stock-balance";
import { lockEnabledDriver, recordDriverAssignment } from "@/lib/driver-assignment-lock";
import { assertWarehouseOperationReplay } from "@/modules/inventory/infrastructure/warehouse-operation-replay";
import { z } from "zod";

const id = z.string().cuid();
const schema = z.object({ warehouseId: id, driverId: id, idempotencyKey: z.string().uuid() }).strict();

export async function POST(request: Request, context: { params: Promise<{ orderId: string }> }) {
  try {
    const session = await requireRole(["ADMIN"]);
    if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE");
    const { orderId: rawOrderId } = await context.params;
    const orderId = id.parse(rawOrderId);
    const input = schema.parse(await request.json());
    let result;
    try {
      result = await withTransactionRetry(() => prisma.$transaction(async tx => {
        const fulfillment = await tx.orderFulfillment.findUnique({ where: { orderId }, select: { id: true, warehouseId: true, status: true, allocations: { select: { id: true, orderItemId: true, locationId: true, productId: true, lotId: true, pickedQuantity: true }, orderBy: { id: "asc" } } } });
        if (!fulfillment || fulfillment.warehouseId !== input.warehouseId) throw new HttpError(404, "FULFILLMENT_NOT_FOUND");
        if (fulfillment.status === "LOADED") {
          const stop = await tx.deliveryStop.findUnique({ where: { orderId }, select: { runId: true, run: { select: { driverId: true, warehouseId: true } } } });
          if (!stop || stop.run.driverId !== input.driverId || stop.run.warehouseId !== input.warehouseId) throw new HttpError(409, "WAREHOUSE_LOAD_ASSIGNMENT_CONFLICT");
          try {
            await assertWarehouseOperationReplay(tx, { operation: "LOAD", orderId, runId: stop.runId, actorId: session.user.id, idempotencyKey: input.idempotencyKey, allocationCount: fulfillment.allocations.length });
          } catch { throw new HttpError(409, "LOAD_IDEMPOTENCY_CONFLICT"); }
          return { fulfillment: { id: fulfillment.id, status: fulfillment.status }, runId: stop.runId, replayed: true };
        }
        if (fulfillment.status !== "PICKED") throw new HttpError(409, "INVALID_STATE");
        const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true, shiftId: true, items: { select: { id: true, productId: true, quantity: true } } } });
        if (order.status !== "PENDING_PROCUREMENT" || order.shiftId) throw new HttpError(409, "ORDER_ASSIGNMENT_CONFLICT");
        if (!await lockEnabledDriver(tx, input.driverId)) throw new HttpError(400, "INVALID_DRIVER");
        await recordDriverAssignment(tx, input.driverId);
        const warehouse = await tx.warehouse.findFirst({ where: { id: input.warehouseId, status: "ACTIVE" }, select: { id: true } });
        if (!warehouse) throw new HttpError(400, "INVALID_WAREHOUSE");
        const lines = new Map<string, { orderItemId: string; productId: string; loadedQuantity: number }>();
        for (const allocation of fulfillment.allocations) {
          const item = order.items.find(candidate => candidate.id === allocation.orderItemId);
          if (!item || item.productId !== allocation.productId || allocation.pickedQuantity <= 0) throw new HttpError(409, "INVALID_LOAD_QUANTITY");
          lines.set(item.id, { orderItemId: item.id, productId: item.productId, loadedQuantity: (lines.get(item.id)?.loadedQuantity ?? 0) + allocation.pickedQuantity });
        }
        if (!order.items.length || order.items.some(item => lines.get(item.id)?.loadedQuantity !== item.quantity)) throw new HttpError(409, "INVALID_LOAD_QUANTITY");
        const run = await tx.deliveryRun.create({ data: { number: `RUN-${randomUUID()}`, warehouseId: input.warehouseId, driverId: input.driverId, status: "LOADED", loadedById: session.user.id, loadedAt: new Date(), stops: { create: { orderId, sequence: 1, status: "LOADED", deliveredItems: { create: [...lines.values()] } } } }, select: { id: true } });
        for (const [index, allocation] of fulfillment.allocations.entries()) {
          const quantity = allocation.pickedQuantity;
          const where = { warehouseId: input.warehouseId, locationId: allocation.locationId, productId: allocation.productId, lotId: allocation.lotId, bucket: "PICKED" as const };
          const picked = await tx.stockBalance.findFirst({ where, select: { id: true, quantity: true, version: true } });
          if (!picked || picked.quantity < quantity) throw new HttpError(409, "INSUFFICIENT_PICKED_STOCK");
          const moved = await tx.stockBalance.updateMany({ where: { id: picked.id, version: picked.version, quantity: { gte: quantity } }, data: { quantity: { decrement: quantity }, version: { increment: 1 } } });
          if (moved.count !== 1) throw new HttpError(409, "INSUFFICIENT_PICKED_STOCK");
          const destination = await incrementStockBalance(tx, { ...where, bucket: "LOADED", quantity });
          const common = { warehouseId: input.warehouseId, locationId: allocation.locationId, productId: allocation.productId, lotId: allocation.lotId, type: "LOAD" as const, referenceType: "DELIVERY_RUN", referenceId: run.id, actorId: session.user.id, reason: "تحميل عهدة السائق" };
          await tx.stockMovement.createMany({ data: [
            { ...common, bucket: "PICKED", quantity: -quantity, balanceBefore: picked.quantity, balanceAfter: picked.quantity - quantity, idempotencyKey: `${input.idempotencyKey}:out:${index}` },
            { ...common, bucket: "LOADED", quantity, balanceBefore: destination.previousQuantity, balanceAfter: destination.previousQuantity + quantity, idempotencyKey: `${input.idempotencyKey}:in:${index}` },
          ] });
        }
        const completed = await tx.orderFulfillment.updateMany({ where: { id: fulfillment.id, warehouseId: input.warehouseId, status: "PICKED" }, data: { status: "LOADED" } });
        if (completed.count !== 1) throw new HttpError(409, "LOAD_STATE_CHANGED");
        return { fulfillment: { id: fulfillment.id, status: "LOADED" as const }, runId: run.id, replayed: false };
      }, { isolationLevel: "Serializable" }));
    } catch (error) {
      // A concurrent identical request may commit while this transaction loses
      // serialization or a unique constraint race. Re-read committed evidence;
      // never treat a conflicting key, actor, driver or warehouse as a replay.
      if (isPrismaCode(error, "P2034") || isPrismaCode(error, "P2002")) {
        const replay = await prisma.$transaction(async tx => {
          const fulfillment = await tx.orderFulfillment.findUnique({ where: { orderId }, select: { id: true, status: true, warehouseId: true, allocations: { select: { id: true } } } });
          if (!fulfillment || fulfillment.status !== "LOADED" || fulfillment.warehouseId !== input.warehouseId) return null;
          const stop = await tx.deliveryStop.findUnique({ where: { orderId }, select: { runId: true, run: { select: { driverId: true, warehouseId: true } } } });
          if (!stop || stop.run.driverId !== input.driverId || stop.run.warehouseId !== input.warehouseId) return null;
          try {
            await assertWarehouseOperationReplay(tx, { operation: "LOAD", orderId, runId: stop.runId, actorId: session.user.id, idempotencyKey: input.idempotencyKey, allocationCount: fulfillment.allocations.length });
          } catch { return null; }
          return { fulfillment: { id: fulfillment.id, status: "LOADED" as const }, runId: stop.runId, replayed: true };
        }, { isolationLevel: "ReadCommitted" });
        if (replay) result = replay;
        else throw new HttpError(409, "WAREHOUSE_LOAD_CONFLICT_RETRY");
      } else throw error;
    }
    return apiSuccess({ id: result.fulfillment.id, status: result.fulfillment.status, runId: result.runId, replayed: result.replayed }, { request });
  } catch (error) { return apiError(error, request); }
}
