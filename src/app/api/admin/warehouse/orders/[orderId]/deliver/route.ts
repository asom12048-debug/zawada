import { apiSuccess } from "@/lib/api-response";
import { apiError, HttpError, requireRole } from "@/lib/authorize";
import { confirmOrderDelivery } from "@/lib/confirm-order-delivery";
import { z } from "zod";

const id = z.string().cuid();
const image = z.string().max(1_600_000).regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/);
const quantity = z.number().int().min(0).max(1_000_000);
const money = z.number().finite().nonnegative().max(1_000_000).refine(value => Math.abs(value * 100 - Math.round(value * 100)) < 1e-7, "INVALID_MONEY_PRECISION");
const line = z.object({ orderItemId: id, deliveredQuantity: quantity, returnedQuantity: quantity, damagedQuantity: quantity }).strict();
const schema = z.object({ warehouseId: id, recipientName: z.string().trim().min(2).max(100).refine(value => !/[\u0000-\u001f\u007f]/.test(value)), paymentMethod: z.literal("CASH"), amountCollected: money, signatureData: image, proofImageData: image, idempotencyKey: z.string().uuid(), items: z.array(line).min(1).max(100) }).strict();

const MAX_DELIVERY_BODY_BYTES = 3_300_000;

async function readJsonBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "VALIDATION_ERROR");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let length = 0;
  let body = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_DELIVERY_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new HttpError(413, "DELIVERY_PROOF_TOO_LARGE");
      }
      try { body += decoder.decode(value, { stream: true }); } catch {
        await reader.cancel().catch(() => undefined);
        throw new HttpError(400, "VALIDATION_ERROR");
      }
    }
    try {
      body += decoder.decode();
      return JSON.parse(body) as unknown;
    } catch { throw new HttpError(400, "VALIDATION_ERROR"); }
  } finally { reader.releaseLock(); }
}


export async function POST(request: Request, context: { params: Promise<{ orderId: string }> }) {
  try {
    const session = await requireRole(["ADMIN"]);
    if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE");
    const declaredHeader = request.headers.get("content-length");
    if (declaredHeader !== null) {
      if (!/^[0-9]+$/.test(declaredHeader)) throw new HttpError(400, "VALIDATION_ERROR");
      if (Number(declaredHeader) > MAX_DELIVERY_BODY_BYTES) throw new HttpError(413, "DELIVERY_PROOF_TOO_LARGE");
    }
    const { orderId: rawOrderId } = await context.params;
    const orderId = id.parse(rawOrderId);
    const input = schema.parse(await readJsonBody(request));
    const ids = new Set(input.items.map(item => item.orderItemId));
    if (ids.size !== input.items.length) throw new HttpError(400, "DUPLICATE_ORDER_ITEM");
    const { paymentMethod, amountCollected, idempotencyKey, ...proof } = input;
    const result = await confirmOrderDelivery({ orderId, actorId: session.user.id, driverOnly: false, paymentMethod, amount: amountCollected, idempotencyKey, proof });
    return apiSuccess({ orderId: result.orderId, status: "DELIVERED", replayed: result.replayed }, { request });
  } catch (error) { return apiError(error, request); }
}
