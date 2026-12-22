import { HttpError } from "@/lib/authorize";

/** Fail closed for cookie-authenticated credential mutations without same-origin evidence. */
export function assertPasswordMutationOrigin(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") throw new HttpError(403, "CROSS_SITE_REQUEST_FORBIDDEN");
  const origin = request.headers.get("origin");
  if (origin) {
    let expected: string;
    try { expected = new URL(request.url).origin; } catch { throw new HttpError(403, "INVALID_REQUEST_ORIGIN"); }
    if (origin !== expected) throw new HttpError(403, "CROSS_SITE_REQUEST_FORBIDDEN");
  }
  // A browser session cookie without a matching Origin or explicit same-origin
  // Fetch Metadata is not sufficient proof for a privileged mutation.
  if (request.headers.has("cookie") && !origin && site !== "same-origin") {
    throw new HttpError(403, "MISSING_REQUEST_ORIGIN");
  }
}
