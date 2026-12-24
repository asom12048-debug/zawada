export type RecoveryAccount = { id: string; name: string; role: string };

export const RECOVERY_SEARCH_MIN = 3;

/** ADMIN account search used by the password-recovery page. Throws on any unsuccessful or malformed response. */
export async function searchRecoveryAccounts(query: string, fetcher: typeof fetch = fetch): Promise<RecoveryAccount[]> {
  const response = await fetcher(`/api/admin/users/password-recovery-lookup?q=${encodeURIComponent(query.trim())}`, { cache: "no-store", credentials: "same-origin" });
  const body = await response.json() as { ok?: boolean; data?: { users?: RecoveryAccount[] } };
  if (!response.ok || !body.ok || !Array.isArray(body.data?.users)) throw new Error("RECOVERY_SEARCH_FAILED");
  return body.data.users;
}
