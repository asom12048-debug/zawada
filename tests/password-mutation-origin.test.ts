import { describe, expect, it } from "vitest";
import { assertPasswordMutationOrigin } from "@/lib/password-mutation-origin";
const url = "https://<scrubbed-url-domain>/api/admin/users/reset-password";
describe("credential mutation origin protection", () => {
  it("accepts same-origin browser requests", () => {
    expect(() => assertPasswordMutationOrigin(new Request(url, { headers: { origin: "https://<scrubbed-url-domain>", "sec-fetch-site": "same-origin" } }))).not.toThrow();
  });
  it("rejects cross-origin Origin and Fetch Metadata", () => {
    expect(() => assertPasswordMutationOrigin(new Request(url, { headers: { origin: "https://<scrubbed-url-domain>" } }))).toThrow();
    expect(() => assertPasswordMutationOrigin(new Request(url, { headers: { "sec-fetch-site": "cross-site" } }))).toThrow();
    expect(() => assertPasswordMutationOrigin(new Request(url, { headers: { "sec-fetch-site": "same-site" } }))).toThrow();
  });
});
