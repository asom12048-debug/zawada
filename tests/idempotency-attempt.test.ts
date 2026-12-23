import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { idempotencyAttemptFor } from "../src/lib/idempotency-attempt";

describe("idempotency attempt retention", () => {
  it("reuses a key only while the operation payload is unchanged", () => {
    const createKey = vi.fn(randomUUID);
    const first = idempotencyAttemptFor(null, "intent-a", createKey);
    const retry = idempotencyAttemptFor(first, "intent-a", createKey);
    const changed = idempotencyAttemptFor(retry, "intent-b", createKey);
    expect(retry).toEqual(first);
    expect(changed.signature).toBe("intent-b");
    expect(changed.key).not.toBe(first.key);
    expect(changed.key).toMatch(/^[0-9a-f-]{36}$/i);
    expect(createKey).toHaveBeenCalledTimes(2);
  });
  it("replaces malformed persisted keys instead of reusing them", () => {
    const freshKey = randomUUID();
    const createKey = vi.fn(() => freshKey);
    const invalid = { signature: "intent-a", key: "not-a-uuid" } as never;
    expect(idempotencyAttemptFor(invalid, "intent-a", createKey)).toEqual({
      signature: "intent-a",
      key: freshKey,
    });
    expect(createKey).toHaveBeenCalledOnce();
  });
});
