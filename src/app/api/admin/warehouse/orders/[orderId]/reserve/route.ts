import { apiError, HttpError, requireRole } from "@/lib/authorize";
import { reserveViaUnifiedOrdersRoute } from "@/modules/inventory/infrastructure/unified-orders-route-cutover";
import { z } from "zod";

const id = z.string().cuid();
const inputSchema = z.object({ warehouseId: id, idempotencyKey: z.string().uuid() }).strict();

/** Single reservation writer: no legacy Prisma mutations or feature-flag fallback. */
export async function POST(request: Request, context: { params: Promise<{ orderId: string }> }) {
  try {
    const session = await requireRole(["ADMIN", "ACCOUNTANT"]);
    if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE");
    const { orderId: rawOrderId } = await context.params;
    const orderId = id.parse(rawOrderId);
    const input = inputSchema.parse(await request.json());
    return await reserveViaUnifiedOrdersRoute(request, {
      orderId,
      warehouseId: input.warehouseId,
      actorId: session.user.id,
      idempotencyKey: input.idempotencyKey,
    });
  } catch (error) {
    return apiError(error, request);
  }
}
