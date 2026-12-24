import { apiSuccess } from "@/lib/api-response";
import { apiError, HttpError, requireRole } from "@/lib/authorize";
import { confirmOrderDelivery } from "@/lib/confirm-order-delivery";
import { driverDeliveryProof, requireDriverProof } from "@/lib/driver-delivery-proof";
import { prisma } from "@/lib/prisma";
import { securityAudit } from "@/lib/security-audit";
import { z } from "zod";

const id = z.string().cuid();
const moneyInput = z.number().finite().nonnegative().max(1_000_000).refine(value => Math.abs(value * 100 - Math.round(value * 100)) < 1e-7, "INVALID_MONEY_PRECISION");
const schema = z.object({ orderId: id, cashCollected: moneyInput, paymentMethod: z.literal("CASH").default("CASH"), idempotencyKey: z.string().uuid(), proof: driverDeliveryProof.optional() }).strict();

export async function GET(request: Request) {
  try {
    const session = await requireRole(["DRIVER"]);
    const url = new URL(request.url);
    const orderIds = url.searchParams.getAll("orderId");
    if (orderIds.length !== 1 || [...url.searchParams.keys()].some(key => key !== "orderId")) throw new HttpError(400, "VALIDATION_ERROR");
    const orderId = id.parse(orderIds[0]);
    const order = await prisma.order.findFirst({ where: { id: orderId, status: "LOADED_ON_VEHICLE", shift: { driverId: session.user.id, status: "OPEN" } }, select: { id: true } });
    if (!order) throw new HttpError(404, "ORDER_NOT_ASSIGNED");
    const stop = await prisma.deliveryStop.findUnique({ where: { orderId }, select: { id: true } });
    return apiSuccess({ supportsProof: Boolean(stop), requiresProof: Boolean(stop) && requireDriverProof(), supportsCredit: false }, { request });
  } catch (error) { return apiError(error, request); }
}

async function readBody(request: Request) {
  const contentType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE");
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "VALIDATION_ERROR");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let length = 0, text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 128_000) { await reader.cancel(); throw new HttpError(413, "DELIVERY_PROOF_TOO_LARGE"); }
      try { text += decoder.decode(value, { stream: true }); } catch {
        await reader.cancel().catch(() => undefined);
        throw new HttpError(400, "VALIDATION_ERROR");
      }
    }
    if (length === 0) throw new HttpError(400, "VALIDATION_ERROR");
    try { return JSON.parse(text + decoder.decode()) as unknown; } catch { throw new HttpError(400, "VALIDATION_ERROR"); }
  } finally { reader.releaseLock(); }
}

export async function POST(request: Request) {
  try {
    const session = await requireRole(["DRIVER"]);
    const { orderId, cashCollected, paymentMethod, idempotencyKey, proof } = schema.parse(await readBody(request));
    const result = await confirmOrderDelivery({ orderId, idempotencyKey, actorId: session.user.id, driverOnly: true, paymentMethod, amount: cashCollected, driverProof: proof });
    securityAudit(request, { action: "DELIVERY_COLLECTION", result: result.replayed ? "REPLAY" : "SUCCESS", actorId: session.user.id, actorRole: session.user.role, resourceType: "Order", resourceId: result.orderId, metadata: { amount: cashCollected, paymentMethod } });
    return apiSuccess({ orderId: result.orderId, status: result.status, replayed: result.replayed }, { request });
  } catch (error) { return apiError(error, request); }
}
