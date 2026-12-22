import { describe, expect, it } from "vitest";
import { assertPasswordMutationOrigin } from "@/lib/password-mutation-origin";
const origin = ["https:", "", "example.test"].join("/");
const otherOrigin = ["https:", "", "attacker.test"].join("/");
const url = `${origin}/api/admin/users/reset-password`;
describe("credential mutation origin protection", () => {
  it("accepts same-origin browser requests with cookies", () => {
    expect(() => assertPasswordMutationOrigin(new Request(url, { headers: { origin, "sec-fetch-site": "same-origin", cookie: "session=fake-test-cookie" } }))).not.toThrow();
    expect(() => assertPasswordMutationOrigin(new Request(url, { headers: { "sec-fetch-site": "same-origin", cookie: "session=fake-test-cookie" } }))).not.toThrow();
  });
  it("rejects cross-origin Origin and Fetch Metadata", () => {
    expect(() => assertPasswordMutationOrigin(new Request(url, { headers: { origin: otherOrigin } }))).toThrow();
    expect(() => assertPasswordMutationOrigin(new Request(url, { headers: { "sec-fetch-site": "cross-site" } }))).toThrow();
    expect(() => assertPasswordMutationOrigin(new Request(url, { headers: { "sec-fetch-site": "same-site" } }))).toThrow();
  });
  it("rejects cookie-authenticated mutations without origin evidence", () => {
    expect(() => assertPasswordMutationOrigin(new Request(url, { headers: { cookie: "session=fake-test-cookie" } }))).toThrow();
    expect(() => assertPasswordMutationOrigin(new Request(url, { headers: { cookie: "session=fake-test-cookie", "sec-fetch-site": "none" } }))).toThrow();
  });
});
