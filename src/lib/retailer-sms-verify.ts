type Purpose = "register" | "reset";
export type RetailerVerificationMode = "agent_presence";

// SMS ownership verification is deliberately unconfigured in this clean baseline.
// Add a new provider adapter only after selecting and provisioning the replacement service.
// These functions fail closed and never make outbound requests.
export function retailerVerificationMode(): RetailerVerificationMode | null {
 const mode = process.env.RETAILER_VERIFICATION_MODE;
 if (mode === "agent_presence" && (process.env.NODE_ENV !== "production" || process.env.RETAILER_AGENT_PRESENCE_PRODUCTION_CONFIRMED === "true")) return "agent_presence";
 return null;
}

export function retailerSmsReady(_purpose: Purpose): boolean { return false; }
export async function startRetailerSms(_purpose: Purpose, _phone: string): Promise<string | null> { return null; }
export async function verifyRetailerSms(_purpose: Purpose, _phone: string, _sid: string, _code: string): Promise<boolean> { return false; }

export function fieldEnrollmentVerificationMode(): RetailerVerificationMode | null {
 return retailerVerificationMode();
}

// In-person attestation is valid ONLY inside the authenticated, enabled field-agent
// enrollment action, with explicit consent and an exact phone confirmation.
export function verifyAgentPresence(agentId: string | null, phone: string | null, confirmedPhone: string, consent: boolean) {
 return fieldEnrollmentVerificationMode() === "agent_presence" && Boolean(agentId && phone && consent && confirmedPhone === phone);
}
