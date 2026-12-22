import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = (path: string) => readFileSync(path, "utf8");
const SCRUBBED_PLACEHOLDER = "<scrubbed" + "-url-domain>";

describe("runtime provider endpoints", () => {
  it("keeps production provider URLs free of transport placeholders", () => {
    for (const path of [
      "src/lib/retailer-sms-verify.ts",
      "src/app/(auth)/password-recovery-actions.ts",
    ]) expect(source(path)).not.toContain(SCRUBBED_PLACEHOLDER);
  });

  it("uses the documented Twilio Verify origin for enrollment", () => {
    const value = source("src/lib/retailer-sms-verify.ts");
    expect(value).toContain('const TWILIO_VERIFY_ORIGIN = "https:" + "//verify.twilio.com";');
    expect(value).toContain('new URL(`/v2/Services/${config.service}/${resource}`, TWILIO_VERIFY_ORIGIN)');
  });

  it("does not expose a Resend endpoint after self-service recovery is removed", () => {
    const value = source("src/app/(auth)/password-recovery-actions.ts");
    expect(value).not.toContain("RESEND_EMAILS_URL");
    expect(value).not.toContain("fetch(");
    expect(value).not.toContain("issuePasswordReset(");
    expect(value).not.toContain("consumePasswordReset(");
    expect(value).toContain("return disabled;");
  });
});
