import test from "node:test";
import assert from "node:assert/strict";
import { validateStagingUrl } from "../../scripts/validate-staging-url.mjs";

test("accepts a clean HTTPS staging origin", () => {
  assert.equal(validateStagingUrl("https://staging.example.test"), "https://staging.example.test");
});

test("rejects HTTP, embedded credentials, paths, query strings and fragments", () => {
  for (const value of [
    "http://staging.example.test",
    "https://user:secret@staging.example.test",
    "https://staging.example.test/private",
    "https://staging.example.test/?token=secret",
    "https://staging.example.test/#fragment",
  ]) {
    assert.throws(() => validateStagingUrl(value));
  }
});

test("rejects malformed and empty URLs", () => {
  assert.throws(() => validateStagingUrl(""));
  assert.throws(() => validateStagingUrl("not-a-url"));
});
