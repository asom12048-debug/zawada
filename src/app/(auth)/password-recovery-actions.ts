"use server";

// Self-service password recovery is intentionally disabled. Only an authenticated
// administrator may issue a temporary credential through the protected admin API.
// Keep these exports to safely reject stale forms and direct Server Action calls.
export type RecoveryState = { kind: "idle" | "success" | "error"; message: string };
const disabled: RecoveryState = { kind: "error", message: "استعادة كلمة المرور متاحة فقط عبر الإدارة. تواصل مع المسؤول عن حسابك." };

export async function requestPasswordReset(_previous: RecoveryState, _data: FormData): Promise<RecoveryState> {
  return disabled;
}

export async function finishPasswordReset(_previous: RecoveryState, _data: FormData): Promise<RecoveryState> {
  return disabled;
}
