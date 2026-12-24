import { randomUUID } from "node:crypto";
import { apiSuccess } from "@/lib/api-response";
import { apiError, HttpError, requireRole } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { isPrismaCode, withTransactionRetry } from "@/lib/prisma-errors";
import { readBoundedJsonBody } from "@/lib/bounded-json-body";
import { securityAudit } from "@/lib/security-audit";
import { hasUnitCostPrecision } from "@/lib/money-precision";
import { endOfBusinessDateKey } from "@/lib/business-calendar";
import { z } from "zod";

const id = z.string().cuid();
const safeText = (max: number) => z.string().trim().min(1).max(max).refine(value => !/[\u0000-\u001f\u007f]/.test(value), "CONTROL_CHARACTERS_NOT_ALLOWED");
const quantity = z.number().int().min(0).max(1_000_000);
const unitCost = z.number().finite().nonnegative().max(1_000_000).refine(value => hasUnitCostPrecision(value), "INVALID_MONEY_PRECISION");
function endOfExpiryDate(value: string): Date | null {
  try {
    return endOfBusinessDateKey(value);
  } catch {
    return null;
  }
}

const expiresAt = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const timestamp = endOfExpiryDate(value);
  return timestamp !== null && timestamp.getTime() > Date.now();
}, "EXPIRY_MUST_BE_FUTURE").optional();
const lineSchema = z.object({ productId: id, lotNumber: safeText(80), expiresAt, acceptedQuantity: quantity, rejectedQuantity: quantity, unitCost, rejectionReason: safeText(250).optional() }).strict()
  .refine(value => value.acceptedQuantity + value.rejectedQuantity > 0, "EMPTY_LINE")
  .refine(value => value.rejectedQuantity === 0 || Boolean(value.rejectionReason), "REJECTION_REASON_REQUIRED");
const schema = z.object({ supplierId: id, warehouseId: id, receivingLocationId: id, supplierDocumentNumber: safeText(80), notes: z.string().trim().max(500).optional(), idempotencyKey: z.string().uuid(), lines: z.array(lineSchema).min(1).max(100) }).strict();
const receiptResult = { id: true, number: true, status: true, supplierDocumentNumber: true, warehouseId: true, receivingLocationId: true, purchaseOrder: { select: { supplierId: true } }, items: { select: { productId: true, acceptedQuantity: true, rejectedQuantity: true, unitCost: true, lot: { select: { lotNumber: true, expiresAt: true } } } } } as const;

export async function POST(request: Request) {
  try {
    const session = await requireRole(["ADMIN", "ACCOUNTANT"]);
    if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE");
    const body = await readBoundedJsonBody(request, 256_000, "PAYLOAD_TOO_LARGE");
    if (!body.ok) throw new HttpError(body.status, body.code);
    const input = schema.parse(body.value);
    const duplicateProducts = new Set(input.lines.map(line => `${line.productId}\0${line.lotNumber}`));
    if (duplicateProducts.size !== input.lines.length) throw new HttpError(400, "DUPLICATE_RECEIPT_LINE");
    const result = await withTransactionRetry(() => prisma.$transaction(async transaction => {
      const existing = await transaction.goodsReceipt.findUnique({ where: { idempotencyKey: input.idempotencyKey }, select: receiptResult });
      if (existing) {
        if (existing.items.some(item => item.lot === null)) throw new HttpError(409, "IDEMPOTENCY_KEY_CONFLICT");
        const recorded = existing.items.map(item => ({ productId: item.productId, lotNumber: item.lot!.lotNumber, expiresAt: item.lot!.expiresAt?.toISOString().slice(0, 10) ?? null, acceptedQuantity: item.acceptedQuantity, rejectedQuantity: item.rejectedQuantity, unitCost: item.unitCost.toFixed(4) })).sort((a,b) => `${a.productId}\0${a.lotNumber}`.localeCompare(`${b.productId}\0${b.lotNumber}`));
        const requested = input.lines.map(line => ({ productId: line.productId, lotNumber: line.lotNumber, expiresAt: line.expiresAt ?? null, acceptedQuantity: line.acceptedQuantity, rejectedQuantity: line.rejectedQuantity, unitCost: line.unitCost.toFixed(4) })).sort((a,b) => `${a.productId}\0${a.lotNumber}`.localeCompare(`${b.productId}\0${b.lotNumber}`));
        if (existing.warehouseId !== input.warehouseId || existing.receivingLocationId !== input.receivingLocationId || existing.purchaseOrder.supplierId !== input.supplierId || existing.supplierDocumentNumber !== input.supplierDocumentNumber || JSON.stringify(recorded) !== JSON.stringify(requested)) throw new HttpError(409, "IDEMPOTENCY_KEY_CONFLICT");
        return { receipt: existing, replayed: true as const };
      }
      const duplicateDocument = await transaction.goodsReceipt.findFirst({
        where: {
          warehouseId: input.warehouseId,
          supplierDocumentNumber: input.supplierDocumentNumber,
          purchaseOrder: { supplierId: input.supplierId },
        },
        select: { id: true },
      });
      if (duplicateDocument) throw new HttpError(409, "SUPPLIER_DOCUMENT_ALREADY_RECEIVED");

      const location = await transaction.warehouseLocation.findFirst({ where: { id: input.receivingLocationId, warehouseId: input.warehouseId, warehouse: { status: "ACTIVE" }, type: "RECEIVING", isActive: true }, select: { id: true } });
      if (!location) throw new HttpError(400, "INVALID_RECEIVING_LOCATION");
      const supplier = await transaction.supplier.findUnique({ where: { id: input.supplierId }, select: { id: true } });
      if (!supplier) throw new HttpError(400, "INVALID_SUPPLIER");
      const productIds = [...new Set(input.lines.map(line => line.productId))];
      const products = await transaction.product.findMany({ where: { id: { in: productIds }, supplierId: input.supplierId }, select: { id: true } });
      if (products.length !== productIds.length) throw new HttpError(400, "PRODUCT_SUPPLIER_MISMATCH");
      const suffix = randomUUID();
      const purchaseOrder = await transaction.purchaseOrder.create({ data: { number: `PO-AUTO-${suffix}`, supplierId: input.supplierId, warehouseId: input.warehouseId, status: "RECEIVED", notes: input.notes ?? null, createdById: session.user.id, approvedById: session.user.id, approvedAt: new Date(), items: { create: input.lines.map(line => ({ productId: line.productId, orderedQuantity: line.acceptedQuantity + line.rejectedQuantity, receivedQuantity: line.acceptedQuantity, unitCost: line.unitCost })) } }, select: { id: true } });
      const receipt = await transaction.goodsReceipt.create({ data: { number: `GR-${suffix}`, supplierDocumentNumber: input.supplierDocumentNumber, purchaseOrderId: purchaseOrder.id, warehouseId: input.warehouseId, receivingLocationId: location.id, status: "POSTED", idempotencyKey: input.idempotencyKey, createdById: session.user.id, postedById: session.user.id, postedAt: new Date() }, select: { id: true, number: true, status: true } });
      for (const [index, line] of input.lines.entries()) {
        const expiry = line.expiresAt ? endOfExpiryDate(line.expiresAt) : null;
        const lot = await transaction.inventoryLot.upsert({ where: { warehouseId_productId_lotNumber: { warehouseId: input.warehouseId, productId: line.productId, lotNumber: line.lotNumber } }, update: {}, create: { warehouseId: input.warehouseId, productId: line.productId, lotNumber: line.lotNumber, expiresAt: expiry, unitCost: line.unitCost }, select: { id: true, expiresAt: true, unitCost: true } });
        if ((lot.expiresAt?.toISOString() ?? null) !== (expiry?.toISOString() ?? null) || !lot.unitCost.eq(line.unitCost)) throw new HttpError(409, "LOT_METADATA_CONFLICT");
        await transaction.goodsReceiptItem.create({ data: { receiptId: receipt.id, productId: line.productId, lotId: lot.id, acceptedQuantity: line.acceptedQuantity, rejectedQuantity: line.rejectedQuantity, rejectionReason: line.rejectionReason ?? null, unitCost: line.unitCost } });
        if (line.acceptedQuantity > 0) {
          const key = { locationId_productId_lotId_bucket: { locationId: location.id, productId: line.productId, lotId: lot.id, bucket: "AVAILABLE" as const } };
          const before = await transaction.stockBalance.findUnique({ where: key, select: { quantity: true } });
          const balanceBefore = before?.quantity ?? 0;
          await transaction.stockBalance.upsert({ where: key, update: { quantity: { increment: line.acceptedQuantity }, version: { increment: 1 } }, create: { warehouseId: input.warehouseId, locationId: location.id, productId: line.productId, lotId: lot.id, bucket: "AVAILABLE", quantity: line.acceptedQuantity } });
          await transaction.stockMovement.create({ data: { warehouseId: input.warehouseId, locationId: location.id, productId: line.productId, lotId: lot.id, type: "PURCHASE_RECEIPT", bucket: "AVAILABLE", quantity: line.acceptedQuantity, balanceBefore, balanceAfter: balanceBefore + line.acceptedQuantity, referenceType: "GOODS_RECEIPT", referenceId: receipt.id, idempotencyKey: `${input.idempotencyKey}:${index}`, actorId: session.user.id, reason: "استلام مورد معتمد" } });
        }
      }
      return { receipt, replayed: false as const };
    }, { isolationLevel: "Serializable" }));
    securityAudit(request, { action: "GOODS_RECEIPT_POST", result: result.replayed ? "REPLAY" : "SUCCESS", actorId: session.user.id, actorRole: session.user.role, resourceType: "GoodsReceipt", resourceId: result.receipt.id, metadata: { warehouseId: input.warehouseId, supplierId: input.supplierId, lineCount: input.lines.length } });
    return apiSuccess({ id: result.receipt.id, number: result.receipt.number, status: result.receipt.status, replayed: result.replayed }, { request, status: result.replayed ? 200 : 201 });
  } catch (error) {
    if (isPrismaCode(error, "P2034")) return apiError(new HttpError(409, "GOODS_RECEIPT_CONFLICT_RETRY"), request);
    return apiError(error, request);
  }
}
