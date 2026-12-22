export type RetailerVerificationMode = "agent_presence";

// An absent, misspelled, or unconfirmed production mode never enables enrollment.
export function retailerVerificationMode(): RetailerVerificationMode | null {
 const mode = process.env.RETAILER_VERIFICATION_MODE;
 if (mode === "agent_presence" && (process.env.NODE_ENV !== "production" || process.env.RETAILER_AGENT_PRESENCE_PRODUCTION_CONFIRMED === "true")) return "agent_presence";
 return null;
}

export function fieldEnrollmentVerificationMode(): RetailerVerificationMode | null {
 return retailerVerificationMode();
}
// In-person attestation is valid ONLY inside the authenticated, enabled field-agent
// enrollment action, with explicit consent and an exact phone confirmation.
export function verifyAgentPresence(agentId: string | null, phone: string | null, confirmedPhone: string, consent: boolean) {
 return fieldEnrollmentVerificationMode() === "agent_presence" && Boolean(agentId && phone && consent && confirmedPhone === phone);
}
