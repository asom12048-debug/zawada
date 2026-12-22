"use server";

type Purpose = "register" | "reset";
const smsDisabled = { ok: false as const, message: "خدمة الرسائل غير مفعّلة حاليًا." };
const recoveryDisabled = { ok: false as const, message: "استعادة كلمة المرور عبر الرسائل متوقفة. تواصل مع الإدارة." };

export async function requestRetailerCode(purpose: Purpose, _input: string): Promise<{ ok: false; message: string } | { ok: true; token: string }> {
  // SMS verification provider has been removed; deny before any database access.
  if (purpose === "reset") return recoveryDisabled;
  return smsDisabled;
}

export async function registerRetailer(_input: unknown, _phoneInput: string, _token: string, _code: string) {
  // Self-registration via SMS is disabled until an SMS verification provider is configured.
  return smsDisabled;
}

export async function resetRetailerPassword(_phoneInput: string, _token: string, _code: string, _input: unknown) {
  // No credential changes are allowed through the former SMS recovery action.
  return recoveryDisabled;
}
