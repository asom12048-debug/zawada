import type { Prisma } from "@/generated/prisma/client";
import { HttpError } from "@/lib/authorize";
import { requireDriverProof, type DriverDeliveryProof } from "@/lib/driver-delivery-proof";
import { prisma } from "@/lib/prisma";

type Proof = { warehouseId: string; recipientName: string; signatureData: string; proofImageData: string; items: { orderItemId: string; deliveredQuantity: number; returnedQuantity: number; damagedQuantity: number }[] };
type Delivery = { orderId: string; actorId: string; driverOnly: boolean; paymentMethod: "CASH"; amount: number; idempotencyKey: string; proof?: Proof; driverProof?: DriverDeliveryProof };

async function post(tx: Prisma.TransactionClient, input: Delivery) {
  const { orderId, actorId, paymentMethod, amount, proof, driverProof } = input;
  const order = await tx.order.findUnique({ where: { id: orderId }, include: { shift: true, retailer: true, items: true } });
  if (!order || (input.driverOnly && order.shift?.driverId !== actorId)) throw new HttpError(404, "ORDER_NOT_ASSIGNED");
  const fulfillment = await tx.orderFulfillment.findUnique({ where: { orderId }, include: { allocations: { orderBy: { id: "asc" } } } });
  const stop = await tx.deliveryStop.findUnique({ where: { orderId }, include: { run: true, deliveredItems: true } });
  if (Boolean(fulfillment) !== Boolean(stop) || (proof && fulfillment?.warehouseId !== proof.warehouseId)) throw new HttpError(409, "DELIVERY_LINK_MISMATCH");
  if (stop && (!order.shift || stop.run.driverId !== order.shift.driverId || stop.run.warehouseId !== fulfillment?.warehouseId)) throw new HttpError(409, "DELIVERY_LINK_MISMATCH");
  if (driverProof && !stop) throw new HttpError(409, "DELIVERY_LINK_MISMATCH");
  const key = `delivery:${input.idempotencyKey}`;
  const status = "DELIVERED_PAID" as const;
  const expected = order.finalPayableCod;
  if (!expected.eq(amount)) throw new HttpError(400, input.driverOnly ? "CASH_MUST_EQUAL_COD" : "INVALID_COLLECTED_AMOUNT");
  const response = (replayed: boolean, deliveredAt: Date | null) => ({ orderId, status, id: fulfillment?.id ?? null, stopId: stop?.id ?? null, runId: stop?.runId ?? null, deliveredAt: deliveredAt?.toISOString() ?? null, replayed });
  const priorCash = await tx.cashTransaction.findUnique({ where: { idempotencyKey: key } });
  if (priorCash && (priorCash.shiftId !== order.shiftId || priorCash.type !== "DELIVERY_COLLECTION" || priorCash.notes !== `order:${orderId}` || !priorCash.amount.eq(amount))) throw new HttpError(409, "IDEMPOTENCY_KEY_CONFLICT");
  if (proof && (!stop || proof.items.length !== stop.deliveredItems.length || new Set(proof.items.map(line => line.orderItemId)).size !== proof.items.length || proof.items.some(line => line.returnedQuantity !== 0 || line.damagedQuantity !== 0 || !stop.deliveredItems.some(item => item.orderItemId === line.orderItemId && item.loadedQuantity === line.deliveredQuantity)))) throw new HttpError(409, "FULL_DELIVERY_REQUIRED");
  const evidence = proof ?? driverProof;
  if (order.status === status && order.deliveredAt && Boolean(priorCash) && (!stop || (fulfillment?.status === "DELIVERED" && stop.status === "DELIVERED" && stop.paymentMethod === paymentMethod && stop.amountCollected.eq(amount)))) {
    if ((evidence && (stop?.recipientName !== evidence.recipientName || stop.signatureData !== evidence.signatureData)) || (proof && stop?.proofImageUrl !== proof.proofImageData) || (input.driverOnly && !driverProof && stop?.signatureData)) throw new HttpError(409, "IDEMPOTENCY_KEY_CONFLICT");
    return response(true, order.deliveredAt);
  }
  if (priorCash || order.status !== "LOADED_ON_VEHICLE" || order.shift?.status !== "OPEN" || !order.shiftId) throw new HttpError(409, "ORDER_OR_SHIFT_CLOSED");
  if (input.driverOnly && stop && requireDriverProof() && !driverProof) throw new HttpError(422, "DELIVERY_PROOF_REQUIRED");
  const deliveredAt = new Date();
  if (fulfillment && stop) {
    if (fulfillment.status !== "LOADED" || stop.status !== "LOADED" || !["LOADED", "OUT_FOR_DELIVERY"].includes(stop.run.status)) throw new HttpError(409, "INVALID_STATE");
    if (!order.items.length || order.items.length !== stop.deliveredItems.length || order.items.some(line => {
      const allocations = fulfillment.allocations.filter(a => a.orderItemId === line.id);
      return allocations.some(a => a.productId !== line.productId || a.pickedQuantity <= 0) || allocations.reduce((sum, a) => sum + a.pickedQuantity, 0) !== line.quantity || !stop.deliveredItems.some(item => item.orderItemId === line.id && item.productId === line.productId && item.loadedQuantity === line.quantity);
    }) || fulfillment.allocations.some(a => !order.items.some(line => line.id === a.orderItemId))) throw new HttpError(409, "DELIVERY_QUANTITY_MISMATCH");
    for (const [index, a] of fulfillment.allocations.entries()) {
      const balance = await tx.stockBalance.findFirst({ where: { warehouseId: fulfillment.warehouseId, locationId: a.locationId, productId: a.productId, lotId: a.lotId, bucket: "LOADED" } });
      if (!balance || balance.quantity < a.pickedQuantity) throw new HttpError(409, "INSUFFICIENT_LOADED_STOCK");
      const updated = await tx.stockBalance.updateMany({ where: { id: balance.id, version: balance.version, quantity: { gte: a.pickedQuantity } }, data: { quantity: { decrement: a.pickedQuantity }, version: { increment: 1 } } });
      if (updated.count !== 1) throw new HttpError(409, "STOCK_BALANCE_CHANGED");
      await tx.stockMovement.create({ data: { warehouseId: fulfillment.warehouseId, locationId: a.locationId, productId: a.productId, lotId: a.lotId, type: "DELIVERY", bucket: "LOADED", quantity: -a.pickedQuantity, balanceBefore: balance.quantity, balanceAfter: balance.quantity - a.pickedQuantity, referenceType: "DELIVERY_STOP", referenceId: stop.id, idempotencyKey: `delivery-stop:${stop.id}:${index}`, actorId, reason: "Full delivery confirmation" } });
    }
    for (const item of stop.deliveredItems) await tx.deliveryItem.update({ where: { id: item.id }, data: { deliveredQuantity: item.loadedQuantity, returnedQuantity: 0, damagedQuantity: 0 } });
    await tx.deliveryStop.update({ where: { id: stop.id }, data: { status: "DELIVERED", paymentMethod, amountCollected: amount, deliveredAt, ...(evidence ? { recipientName: evidence.recipientName, signatureData: evidence.signatureData } : {}), ...(proof ? { proofImageUrl: proof.proofImageData } : {}) } });
    await tx.orderFulfillment.update({ where: { id: fulfillment.id }, data: { status: "DELIVERED" } });
    if (!await tx.deliveryStop.count({ where: { runId: stop.runId, status: { not: "DELIVERED" } } })) await tx.deliveryRun.update({ where: { id: stop.runId }, data: { status: "CLOSED", closedAt: deliveredAt } });
  }
  const updated = await tx.order.updateMany({ where: { id: orderId, shiftId: order.shiftId, status: "LOADED_ON_VEHICLE" }, data: { status, deliveredAt } });
  if (updated.count !== 1) throw new HttpError(409, "DELIVERY_STATE_CHANGED");
  {
    const shift = await tx.driverShift.updateMany({ where: { id: order.shiftId, status: "OPEN" }, data: { totalCollectedCash: { increment: expected }, currentCashInHand: { increment: expected } } });
    if (shift.count !== 1) throw new HttpError(409, "SHIFT_NOT_OPEN");
    await tx.cashTransaction.create({ data: { shiftId: order.shiftId, type: "DELIVERY_COLLECTION", amount: expected, idempotencyKey: key, notes: `order:${orderId}` } });
  }
  if (order.totalCashbackEarned.gt(0)) {
    await tx.cashbackLedger.create({ data: { retailerId: order.retailerId, orderId, type: "EARNED", amount: order.totalCashbackEarned } });
    await tx.retailerStore.update({ where: { id: order.retailerId }, data: { cashbackBalance: { increment: order.totalCashbackEarned } } });
  }
  return response(false, deliveredAt);
}

export async function confirmOrderDelivery(input: Delivery) {
  if ((input as { paymentMethod: string }).paymentMethod !== "CASH") throw new HttpError(400, "CASH_ONLY_DELIVERY");
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(tx => post(tx, input), { isolationLevel: "Serializable" });
    } catch (error) {
      if (attempt >= 2 || !error || typeof error !== "object" || !("code" in error) || error.code !== "P2034") throw error;
      await new Promise(resolve => setTimeout(resolve, 25 * (attempt + 1)));
    }
  }
}
