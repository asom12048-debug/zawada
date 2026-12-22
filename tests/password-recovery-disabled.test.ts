import { describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ issue: vi.fn(), consume: vi.fn(), budget: vi.fn() }));
vi.mock("@/lib/password-reset-store", () => ({ issuePasswordReset: mocks.issue, consumePasswordReset: mocks.consume, takeResetBudget: mocks.budget }));
import { finishPasswordReset, requestPasswordReset, type RecoveryState } from "../src/app/(auth)/password-recovery-actions";
const idle: RecoveryState = { kind: "idle", message: "" };
describe("admin-only recovery policy", () => {
  it("denies requests for email reset without issuing a token", async () => {
    const form = new FormData(); form.set("email", "user@example.test");
    expect((await requestPasswordReset(idle, form)).kind).toBe("error");
    expect(mocks.issue).not.toHaveBeenCalled();
    expect(mocks.budget).not.toHaveBeenCalled();
  });
  it("rejects old email reset links without changing credentials", async () => {
    const form = new FormData(); form.set("token", "a".repeat(64)); form.set("password", "synthetic-password-1"); form.set("confirmation", "synthetic-password-1");
    expect((await finishPasswordReset(idle, form)).kind).toBe("error");
    expect(mocks.consume).not.toHaveBeenCalled();
  });
});
