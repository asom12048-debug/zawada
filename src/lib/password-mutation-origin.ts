import { HttpError } from "@/lib/authorize";

/** Reject cross-site credential changes and cookie-authenticated requests without origin evidence. */
export function assertPasswordMutationOrigin(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") throw new HttpError(403, "CROSS_SITE_REQUEST_FORBIDDEN");
  const origin = request.headers.get("origin");
  if (origin) {
    let expected: string;
    try { expected = new URL(request.url).origin; } catch { throw new HttpError(403, "INVALID_REQUEST_ORIGIN"); }
    if (origin !== expected) throw new HttpError(403, "CROSS_SITE_REQUEST_FORBIDDEN");
  }
  // Browsers authenticate with cookies. A credential mutation carrying a cookie
  // must prove same origin, rather than silently accepting missing metadata.
  if (request.headers.has("cookie") && !origin && site !== "same-origin") {
    throw new HttpError(403, "MISSING_REQUEST_ORIGIN");
  }
}
