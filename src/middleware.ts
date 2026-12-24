import { NextResponse, type NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { checkDistributedRateLimit } from "./lib/distributed-rate-limit.mjs";
import { isValidClientIp } from "./lib/trusted-client-ip.mjs";

const PUBLIC = ["/login", "/api/auth", "/api/health", "/api/public-product-media", "/products", "/_next", "/favicon.ico", "/zawada-mark.svg", "/zawada-mobile.svg", "/robots.txt", "/sitemap.xml"];
// Account help and activation pages are public only at their exact routes; do not expose future subpaths.
const PUBLIC_EXACT = ["/register", "/forgot-password", "/reset-password", "/activate-shop"];
const E2E_ONLY_PUBLIC = ["/shell-e2e", "/catalog-e2e", "/api/products"];
const WINDOW_MS = 60_000;
const buckets = new Map<string, { count: number; resetAt: number }>();
type Role = "ADMIN" | "ACCOUNTANT" | "DRIVER" | "RETAILER";
const ROLES: Role[] = ["ADMIN", "ACCOUNTANT", "DRIVER", "RETAILER"];
function matchesPath(pathname: string, paths: string[]) { return paths.some(path => pathname === path || pathname.startsWith(`${path}/`)); }
function isPublic(pathname: string) { return PUBLIC_EXACT.some(path => pathname === path || pathname === `${path}/`) || matchesPath(pathname, PUBLIC) || process.env.NODE_ENV !== "production" && process.env.PLAYWRIGHT_E2E === "1" && matchesPath(pathname, E2E_ONLY_PUBLIC); }
function clientKey(req: Request) { return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown"; }
function rateLimitUnavailable() {
  return NextResponse.json({ error: "Rate limiting unavailable" }, { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "5" } });
}
async function rateLimit(req: Request, pathname: string) {
  const isAuth = pathname.startsWith("/api/auth/");
  // Next.js Server Actions POST to page routes, not necessarily /api. Protect every
  // non-safe HTTP method so those mutations cannot bypass the shared limiter.
  const isMutation = !["GET", "HEAD", "OPTIONS"].includes(req.method);
  // The ADMIN account search is a GET that could be scripted to enumerate accounts.
  const isLookup = pathname === "/api/admin/users/password-recovery-lookup";
  if (!isAuth && !isMutation && !isLookup) return null;
  const limit = isAuth ? 20 : isLookup ? 30 : 120;
  const scope = isAuth ? "auth" : isLookup ? "lookup" : "mutation";
  if (process.env.DISTRIBUTED_RATE_LIMIT_ENABLED === "true") {
    try {
      // Enable only after ingress overwrites client-supplied x-real-ip with a verified address.
      if (process.env.RATE_LIMIT_TRUSTED_PROXY !== "true") throw new Error("Trusted ingress not configured");
      const identity = req.headers.get("x-real-ip");
      if (!isValidClientIp(identity)) throw new Error("Missing or invalid trusted client IP");
      const result = await checkDistributedRateLimit({
        url: process.env.DISTRIBUTED_RATE_LIMIT_REST_URL,
        token: process.env.DISTRIBUTED_RATE_LIMIT_REST_TOKEN,
        identity, scope, limit, windowMs: WINDOW_MS,
      });
      if (result.allowed) return null;
      return NextResponse.json({ error: "Too many requests" }, { status: 429, headers: { "Retry-After": String(result.retryAfter), "Cache-Control": "no-store" } });
    } catch {
      // No local fallback when distributed rate-limit enforcement is enabled.
      return rateLimitUnavailable();
    }
  }
  if (process.env.NODE_ENV === "production") return rateLimitUnavailable();
  const now = Date.now();
  const key = `${clientKey(req)}:${scope}`;
  const current = buckets.get(key);
  const bucket = !current || current.resetAt <= now ? { count: 0, resetAt: now + WINDOW_MS } : current;
  bucket.count += 1; buckets.set(key, bucket);
  if (bucket.count <= limit) return null;
  const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
  return NextResponse.json({ error: "Too many requests" }, { status: 429, headers: { "Retry-After": String(retryAfter), "Cache-Control": "no-store" } });
}
function apiAuthError(req: NextRequest, status: 401 | 403) {
  const incoming = req.headers.get("x-request-id")?.trim();
  const requestId = incoming && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(incoming) ? incoming : crypto.randomUUID();
  return NextResponse.json({ ok: false, error: { code: status === 401 ? "UNAUTHORIZED" : "FORBIDDEN", message: status === 401 ? "يلزم تسجيل الدخول للوصول إلى هذه العملية." : "لا تملك الصلاحية اللازمة لتنفيذ هذه العملية." }, requestId }, { status, headers: { "x-request-id": requestId, "Cache-Control": "no-store" } });
}
function unauthorized(req: NextRequest, pathname: string) {
  if (pathname.startsWith("/api/")) return apiAuthError(req, 401);
  const login = new URL("/login", req.url); login.searchParams.set("callbackUrl", pathname); return NextResponse.redirect(login);
}
function allowedRole(path: string, role: Role) {
  const accountantAdminPaths = [
    "/api/admin/kpis",
    "/api/admin/morning-procurement",
    "/api/admin/warehouse/receipts",
    "/api/admin/warehouse/reports/delivery-proofs/export",
    "/api/admin/warehouse/reports/delivery-proofs/export-range",
  ];
  if (
    matchesPath(path, accountantAdminPaths)
    || /^\/api\/admin\/warehouse\/orders\/[^/]+\/(?:reserve|pick)$/.test(path)
  ) return role === "ADMIN" || role === "ACCOUNTANT";
  if (matchesPath(path, ["/admin", "/api/admin"])) return role === "ADMIN";
  if (matchesPath(path, ["/accounting", "/api/accountant"])) return role === "ACCOUNTANT" || role === "ADMIN";
  if (path === "/api/driver/assign-shift") return role === "ADMIN" || role === "ACCOUNTANT";
  if (matchesPath(path, ["/driver", "/api/driver"])) return role === "DRIVER";
  if (matchesPath(path, ["/retailer", "/api/retailer"])) return role === "RETAILER";
  if (matchesPath(path, ["/api/orders"])) return role === "ADMIN" || role === "RETAILER";
  if (matchesPath(path, ["/api/catalog-gallery", "/api/catalog-media", "/api/field-shop-photo", "/api/field-shops", "/api/health", "/api/products"])) return true;
  if (path === "/api" || path.startsWith("/api/")) return false;
  return true;
}
export default async function middleware(req: NextRequest) {
  const pathname = req.nextUrl.pathname;
  const limited = await rateLimit(req, pathname); if (limited) return limited;
  if (pathname === "/api/internal/session-state") return NextResponse.next();
  if (isPublic(pathname)) return NextResponse.next();
  const secret = process.env.AUTH_SECRET;
  if (!secret) return NextResponse.json({ error: "Authentication unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  const token = await getToken({ req, secret });
  if (!token || typeof token.id !== "string" || typeof token.credentialVersion !== "string") return unauthorized(req, pathname);
  let role: Role;
  let mustChange = false;
  try {
    const response = await fetch(new URL("/api/internal/session-state", req.url), { method: "GET", headers: { cookie: req.headers.get("cookie") ?? "" }, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(5000) });
    if (response.status === 401) return unauthorized(req, pathname);
    if (!response.ok) throw new Error("Session verifier unavailable");
    const state: unknown = await response.json();
    if (!state || typeof state !== "object" || !("role" in state) || !ROLES.includes(state.role as Role) || !("passwordChangeRequired" in state) || typeof state.passwordChangeRequired !== "boolean") throw new Error("Invalid session verifier response");
    role = state.role as Role;
    mustChange = state.passwordChangeRequired;
  } catch { return NextResponse.json({ error: "Authentication unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } }); }
  if (mustChange && pathname !== "/change-password" && pathname !== "/api/account/change-password") {
    if (pathname.startsWith("/api/")) return apiAuthError(req, 403);
    return NextResponse.redirect(new URL("/change-password", req.url));
  }
  if (matchesPath(pathname, ["/admin"]) && role === "ACCOUNTANT") return NextResponse.redirect(new URL("/accounting", req.url));
  if (pathname === "/api/account/change-password") return NextResponse.next();
  if (!allowedRole(pathname, role)) return pathname.startsWith("/api/") || pathname === "/api" ? apiAuthError(req, 403) : NextResponse.redirect(new URL("/unauthorized", req.url));
  return NextResponse.next();
}
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
