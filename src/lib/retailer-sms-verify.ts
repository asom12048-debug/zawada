type Purpose = "register" | "reset";
export type RetailerVerificationMode = "twilio" | "agent_presence";
const TWILIO_VERIFY_ORIGIN = "https:" + "//verify.twilio.com";

// An absent, misspelled, or unconfirmed production mode never enables enrollment.
export function retailerVerificationMode(): RetailerVerificationMode | null {
 const mode = process.env.RETAILER_VERIFICATION_MODE;
 if (mode === "twilio") return "twilio";
 if (mode === "agent_presence" && (process.env.NODE_ENV !== "production" || process.env.RETAILER_AGENT_PRESENCE_PRODUCTION_CONFIRMED === "true")) return "agent_presence";
 return null;
}

function credentials(purpose: Purpose) {
 const { TWILIO_VERIFY_REGISTER_SID: registration, TWILIO_VERIFY_RESET_SID: reset, TWILIO_VERIFY_API_KEY: key, TWILIO_VERIFY_API_SECRET: secret } = process.env;
 if (!/^VA[0-9a-f]{32}$/i.test(registration ?? "") || !/^VA[0-9a-f]{32}$/i.test(reset ?? "") || registration?.toLowerCase() === reset?.toLowerCase() || !/^SK[0-9a-f]{32}$/i.test(key ?? "") || !secret) return null;
 return { service: purpose === "register" ? registration : reset, authorization: `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}` };
}

interface VerificationProvider {
 ready(purpose: Purpose): boolean;
 start(purpose: Purpose, phone: string): Promise<string | null>;
 verify(purpose: Purpose, phone: string, sid: string, code: string): Promise<boolean>;
}
async function call(purpose: Purpose, resource: "Verifications" | "VerificationCheck", fields: Record<string, string>) {
 const config = credentials(purpose);
 if (!config) return null;
 const endpoint = new URL(`/v2/Services/${config.service}/${resource}`, TWILIO_VERIFY_ORIGIN);
 const response = await fetch(endpoint.href, { method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10_000), headers: { Authorization: config.authorization, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields) });
 if (!response.ok) return null;
 return await response.json() as { sid?: string; status?: string; to?: string };
}
const twilio: VerificationProvider = {
 ready: purpose => credentials(purpose) !== null,
 async start(purpose, phone) {
  const result = await call(purpose, "Verifications", { To: phone, Channel: "sms" });
  return result?.status === "pending" && result.to === phone && /^VE[0-9a-f]{32}$/i.test(result.sid ?? "") ? result.sid ?? null : null;
 },
 async verify(purpose, phone, sid, code) {
  const result = await call(purpose, "VerificationCheck", { VerificationSid: sid, Code: code });
  return result?.status === "approved" && result.to === phone && result.sid === sid;
 },
};

// SMS registration and recovery NEVER silently switch to agent presence.
function smsProvider(): VerificationProvider | null { return retailerVerificationMode() === "twilio" ? twilio : null; }
export function retailerSmsReady(purpose: Purpose) { return smsProvider()?.ready(purpose) ?? false; }
export async function startRetailerSms(purpose: Purpose, phone: string) { return smsProvider()?.start(purpose, phone) ?? null; }
export async function verifyRetailerSms(purpose: Purpose, phone: string, sid: string, code: string) { return smsProvider()?.verify(purpose, phone, sid, code) ?? false; }

export function fieldEnrollmentVerificationMode(): RetailerVerificationMode | null {
 const mode = retailerVerificationMode();
 return mode === "agent_presence" || mode === "twilio" && retailerSmsReady("register") ? mode : null;
}
// In-person attestation is valid ONLY inside the authenticated, enabled field-agent
// enrollment action, with explicit consent and an exact phone confirmation.
export function verifyAgentPresence(agentId: string | null, phone: string | null, confirmedPhone: string, consent: boolean) {
 return fieldEnrollmentVerificationMode() === "agent_presence" && Boolean(agentId && phone && consent && confirmedPhone === phone);
}
