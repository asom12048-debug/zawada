import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readBoundedJsonBody } from "@/lib/bounded-json-body";

describe("bounded streaming JSON body reader", () => {
  it("parses a valid JSON body within the byte limit", async () => {
    const request = new Request("http://localhost/test", { method: "POST", body: JSON.stringify({ amount: 12 }) });
    await expect(readBoundedJsonBody(request, 100, "PAYLOAD_TOO_LARGE")).resolves.toEqual({ ok: true, value: { amount: 12 } });
  });

  it("rejects actual streamed bytes above the limit without Content-Length", async () => {
    const request = new Request("http://localhost/test", { method: "POST", body: JSON.stringify({ amount: 123456 }) });
    expect(request.headers.has("content-length")).toBe(false);
    await expect(readBoundedJsonBody(request, 8, "PAYLOAD_TOO_LARGE")).resolves.toEqual({ ok: false, status: 413, code: "PAYLOAD_TOO_LARGE" });
  });

  it("counts UTF-8 bytes rather than JavaScript characters", async () => {
    const body = JSON.stringify({ value: "é" });
    const bytes = new TextEncoder().encode(body);
    const request = new Request("http://localhost/test", { method: "POST", body: bytes });
    await expect(readBoundedJsonBody(request, bytes.byteLength - 1, "PAYLOAD_TOO_LARGE")).resolves.toMatchObject({ ok: false, status: 413 });
  });

  it("rejects malformed or oversized declared lengths before reading", async () => {
    const malformed = new Request("http://localhost/test", { method: "POST", headers: { "content-length": "1e3" }, body: "{}" });
    const oversized = new Request("http://localhost/test", { method: "POST", headers: { "content-length": "101" }, body: "{}" });
    await expect(readBoundedJsonBody(malformed, 100, "PAYLOAD_TOO_LARGE")).resolves.toEqual({ ok: false, status: 400, code: "VALIDATION_ERROR" });
    await expect(readBoundedJsonBody(oversized, 100, "PAYLOAD_TOO_LARGE")).resolves.toEqual({ ok: false, status: 413, code: "PAYLOAD_TOO_LARGE" });
  });

  it("rejects malformed UTF-8 and malformed JSON", async () => {
    const invalidUtf8 = new Request("http://localhost/test", { method: "POST", body: new Uint8Array([0xff]) });
    const invalidJson = new Request("http://localhost/test", { method: "POST", body: "{" });
    await expect(readBoundedJsonBody(invalidUtf8, 100, "PAYLOAD_TOO_LARGE")).resolves.toEqual({ ok: false, status: 400, code: "VALIDATION_ERROR" });
    await expect(readBoundedJsonBody(invalidJson, 100, "PAYLOAD_TOO_LARGE")).resolves.toEqual({ ok: false, status: 400, code: "VALIDATION_ERROR" });
  });
});

describe("financial request routes enforce actual streamed body limits", () => {
  it("bounds goods receipt requests at 256 KiB", () => {
    const source = readFileSync("src/app/api/admin/warehouse/receipts/route.ts", "utf8");
    expect(source).toContain('readBoundedJsonBody(request, 256_000, "PAYLOAD_TOO_LARGE")');
    expect(source).not.toContain("request.json()");
  });

  it("bounds receivable payment requests at 16 KiB", () => {
    const source = readFileSync("src/app/api/accountant/receivable-payments/route.ts", "utf8");
    expect(source).toContain('readBoundedJsonBody(request, 16_384, "PAYLOAD_TOO_LARGE")');
    expect(source).not.toContain("request.json()");
  });
});
