import { describe, expect, it } from "vitest";
import { assertPasswordMutationOrigin } from "@/lib/password-mutation-origin";
const origin = ["https:", "", "example.test"].join("/");
const otherOrigin = ["https:", "", "attacker.test"].join("/");
const url = `${origin}/api/admin/users/reset-password`;
describe("credential mutation origin protection", () => {
  it("accepts same-origin browser requests", () => {
    expect(() => assertPasswordMutationOrigin(new Request(url, { headers: { origin, "sec-fetch-site": "same-origin" } }))).not.toThrow();
  });
  it("rejects cross-origin Origin and Fetch Metadata", () => {
    expect(() => assertPasswordMutationOrigin(new Request(url, { headers: { origin: otherOrigin } }))).toThrow();
    expect(() => assertPasswordMutationOrigin(new Request(url, { headers: { "sec-fetch-site": "cross-site" } }))).toThrow();
    expect(() => assertPasswordMutationOrigin(new Request(url, { headers: { "sec-fetch-site": "same-site" } }))).toThrow();
  });
});
