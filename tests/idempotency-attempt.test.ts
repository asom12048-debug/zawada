import { describe, expect, it, vi } from "vitest";
import { idempotencyAttemptFor } from "../src/lib/idempotency-attempt";

describe("idempotency attempt retention", () => {
  it("reuses a key only while the operation payload is unchanged", () => {
    const createKey = vi.fn().mockReturnValueOnce("9ce07839-8dd0-4e3c-9d51-6c1eae99cc5d").mockReturnValueOnce("2ae9d9c4-68a7-4c7f-a401-c4e17cb14520");
    const first = idempotencyAttemptFor(null, "intent-a", createKey);
    const retry = idempotencyAttemptFor(first, "intent-a", createKey);
    const changed = idempotencyAttemptFor(retry, "intent-b", createKey);
    expect(retry).toEqual(first);
    expect(changed).toEqual({ signature: "intent-b", key: "2ae9d9c4-68a7-4c7f-a401-c4e17cb14520" });
    expect(createKey).toHaveBeenCalledTimes(2);
  });
  it("replaces malformed persisted keys instead of reusing them", () => {
    const createKey = vi.fn().mockReturnValue("9ce07839-8dd0-4e3c-9d51-6c1eae99cc5d");
    const invalid = { signature: "intent-a", key: "not-a-uuid" } as never;
    expect(idempotencyAttemptFor(invalid, "intent-a", createKey)).toEqual({
      signature: "intent-a",
      key: "9ce07839-8dd0-4e3c-9d51-6c1eae99cc5d",
    });
    expect(createKey).toHaveBeenCalledOnce();
  });
});
