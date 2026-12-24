import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function run(value: string) {
  return spawnSync(process.execPath, ["scripts/validate-staging-url.mjs", value], {
    encoding: "utf8",
    env: { PATH: process.env.PATH },
  });
}

describe("native staging URL and smoke validation", () => {
  it("accepts only a clean HTTPS origin", () => {
    const result = run("https://staging.example.test");
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe("https://staging.example.test");
  });

  it.each([
    "http://staging.example.test",
    "https://user:secret@staging.example.test",
    "https://staging.example.test/private",
    "https://staging.example.test/?token=secret",
    "https://staging.example.test/#fragment",
    "",
    "not-a-url",
  ])("rejects unsafe staging origin %s", value => {
    expect(run(value).status).toBe(2);
  });

  it("keeps smoke checks restricted to HTTPS, including redirects", () => {
    const script = readFileSync("scripts/staging-smoke.sh", "utf8");
    expect(script).toContain("--proto '=https' --proto-redir '=https'");
    expect(script).toContain("validate-staging-url.mjs");
    expect(script).toContain("/api/health?mode=live");
    expect(script).toContain("/api/health");
  });

  it("has valid Bash syntax", () => {
    const result = spawnSync("bash", ["-n", "scripts/staging-smoke.sh"], { encoding: "utf8" });
    expect(result.status).toBe(0);
  });
});
