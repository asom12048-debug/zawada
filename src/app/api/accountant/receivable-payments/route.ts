import { apiSuccess } from "@/lib/api-response";
import { apiError, HttpError } from "@/lib/authorize";
import { readBoundedJsonBody } from "@/lib/bounded-json-body";
import { recordReceivablePayment } from "@/lib/accounting-receivables";

export async function POST(request: Request) {
 try {
  if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE");
  const body = await readBoundedJsonBody(request, 16_384, "PAYLOAD_TOO_LARGE");
  if (!body.ok) throw new HttpError(body.status, body.code);
  const result = await recordReceivablePayment(body.value);
  return apiSuccess(result, { request, status: result.replayed ? 200 : 201 });
 } catch (error) { return apiError(error, request); }
}
