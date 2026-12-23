import { requestId } from "@/lib/api-response";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const SERVICE = "zawada";
const HEALTH_QUERY_TIMEOUT_MS = 4_000;

function healthHeaders(id: string) {
  return { "cache-control": "no-store, no-cache, must-revalidate, proxy-revalidate", pragma: "no-cache", expires: "0", "x-request-id": id };
}

function timeoutAfter(milliseconds: number) {
  return new Promise<never>((_, reject) => {
    const timer = setTimeout(() => reject(new Error("HEALTH_QUERY_TIMEOUT")), milliseconds);
    timer.unref?.();
  });
}

export async function GET(request: Request) {
  const startedAt = performance.now();
  const id = requestId(request);
  const mode = new URL(request.url).searchParams.get("mode") ?? "ready";

  if (mode === "live") {
    return Response.json({ ok: true, data: { status: "ok", service: SERVICE, check: "liveness", uptimeSeconds: Math.floor(process.uptime()), timestamp: new Date().toISOString() }, requestId: id }, { status: 200, headers: healthHeaders(id) });
  }

  try {
    await Promise.race([prisma.$queryRaw`SELECT 1 AS health`, timeoutAfter(HEALTH_QUERY_TIMEOUT_MS)]);
    return Response.json({ ok: true, data: { status: "ok", service: SERVICE, check: "readiness", database: "ok", uptimeSeconds: Math.floor(process.uptime()), responseTimeMs: Math.round(performance.now() - startedAt), timestamp: new Date().toISOString() }, requestId: id }, { status: 200, headers: healthHeaders(id) });
  } catch (error) {
    console.error(`[${id}] Readiness check failed`, error instanceof Error ? error.message : "UNKNOWN_ERROR");
    return Response.json({ ok: false, error: { code: "SERVICE_NOT_READY", message: "الخدمة غير جاهزة لاستقبال الطلبات حاليًا.", details: { service: SERVICE, check: "readiness", database: "unavailable", uptimeSeconds: Math.floor(process.uptime()), responseTimeMs: Math.round(performance.now() - startedAt), timestamp: new Date().toISOString() } }, requestId: id }, { status: 503, headers: healthHeaders(id) });
  }
}
