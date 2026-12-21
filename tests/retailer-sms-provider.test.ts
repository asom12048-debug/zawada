import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { retailerSmsReady, startRetailerSms, verifyRetailerSms } from "../src/lib/retailer-sms-verify";

const phone = "+970590000000";
const service = `VA${"a".repeat(32)}`;
const resetService = `VA${"b".repeat(32)}`;
const sid = `VE${"c".repeat(32)}`;
const original = { ...process.env };
const fetchMock = vi.fn();
const verifyOrigin = "https:" + "//verify.twilio.com";

beforeEach(() => {
 vi.stubGlobal("fetch", fetchMock);
 process.env.RETAILER_VERIFICATION_MODE = "twilio";
 process.env.TWILIO_VERIFY_REGISTER_SID = service;
 process.env.TWILIO_VERIFY_RESET_SID = resetService;
 process.env.TWILIO_VERIFY_API_KEY = `SK${"d".repeat(32)}`;
 process.env.TWILIO_VERIFY_API_SECRET = "synthetic-test-secret";
 fetchMock.mockReset();
});
afterEach(() => {
 vi.unstubAllGlobals();
 for (const key of ["RETAILER_VERIFICATION_MODE", "TWILIO_VERIFY_REGISTER_SID", "TWILIO_VERIFY_RESET_SID", "TWILIO_VERIFY_API_KEY", "TWILIO_VERIFY_API_SECRET"]) {
  if (original[key] === undefined) delete process.env[key];
  else process.env[key] = original[key];
 }
});

const response = (body: unknown, ok = true) => ({ ok, json: async () => body });
describe("retailer SMS provider integration contract (mocked network)", () => {
 it("fails closed without mode, credentials or with reused service IDs", async () => {
  delete process.env.RETAILER_VERIFICATION_MODE;
  expect(retailerSmsReady("register")).toBe(false);
  expect(await startRetailerSms("register", phone)).toBeNull();
  process.env.RETAILER_VERIFICATION_MODE = "twilio";
  delete process.env.TWILIO_VERIFY_API_SECRET;
  expect(retailerSmsReady("register")).toBe(false);
  expect(await startRetailerSms("register", phone)).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
  process.env.TWILIO_VERIFY_API_SECRET = "synthetic-test-secret";
  process.env.TWILIO_VERIFY_RESET_SID = service;
  expect(retailerSmsReady("reset")).toBe(false);
 });
 it("sends a form POST to the registration Verify service", async () => {
  fetchMock.mockResolvedValue(response({ status: "pending", to: phone, sid }));
  expect(await startRetailerSms("register", phone)).toBe(sid);
  const [url, options] = fetchMock.mock.calls[0];
  expect(url).toBe(`${verifyOrigin}/v2/Services/${service}/Verifications`);
  expect(options).toMatchObject({ method: "POST", redirect: "error", cache: "no-store" });
  expect(options.body.toString()).toContain(`To=${encodeURIComponent(phone)}`);
  expect(options.body.toString()).toContain("Channel=sms");
 });
 it("rejects mismatched recipient, malformed SID, or HTTP failure", async () => {
  fetchMock.mockResolvedValueOnce(response({ status: "pending", to: "+970590000001", sid }))
   .mockResolvedValueOnce(response({ status: "pending", to: phone, sid: "invalid" }))
   .mockResolvedValueOnce(response({}, false));
  expect(await startRetailerSms("register", phone)).toBeNull();
  expect(await startRetailerSms("register", phone)).toBeNull();
  expect(await startRetailerSms("register", phone)).toBeNull();
 });
 it("requires approved status, exact recipient and verification SID", async () => {
  fetchMock.mockResolvedValueOnce(response({ status: "approved", to: phone, sid }))
   .mockResolvedValueOnce(response({ status: "approved", to: phone, sid: `VE${"e".repeat(32)}` }))
   .mockResolvedValueOnce(response({ status: "pending", to: phone, sid }));
  expect(await verifyRetailerSms("reset", phone, sid, "123456")).toBe(true);
  const [url, options] = fetchMock.mock.calls[0];
  expect(url).toBe(`${verifyOrigin}/v2/Services/${resetService}/VerificationCheck`);
  expect(options.body.toString()).toContain(`VerificationSid=${sid}`);
  expect(await verifyRetailerSms("reset", phone, sid, "123456")).toBe(false);
  expect(await verifyRetailerSms("reset", phone, sid, "123456")).toBe(false);
 });
});
