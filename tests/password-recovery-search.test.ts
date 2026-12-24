import { describe, expect, it, vi } from "vitest";
import { searchRecoveryAccounts } from "@/lib/password-recovery-search";

const reply = (body: unknown, status = 200) => vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(body), { status }));

describe("password recovery account search", () => {
  it("calls the lookup route with an encoded, trimmed query and returns accounts", async () => {
    const users = [{ id: "u1", name: "محل النور", role: "RETAILER" }];
    const fetcher = reply({ ok: true, data: { users } });
    await expect(searchRecoveryAccounts("  a&b c ", fetcher)).resolves.toEqual(users);
    expect(fetcher).toHaveBeenCalledWith("/api/admin/users/password-recovery-lookup?q=a%26b%20c", { cache: "no-store", credentials: "same-origin" });
  });

  it("rejects denied and malformed responses", async () => {
    await expect(searchRecoveryAccounts("abc", reply({ ok: false }, 403))).rejects.toThrow("RECOVERY_SEARCH_FAILED");
    await expect(searchRecoveryAccounts("abc", reply({ ok: true, data: {} }))).rejects.toThrow("RECOVERY_SEARCH_FAILED");
  });
});
