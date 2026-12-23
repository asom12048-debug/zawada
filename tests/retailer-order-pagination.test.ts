import { describe, expect, it } from "vitest";
import { parseRetailerOrdersPage, RETAILER_ORDERS_PAGE_SIZE } from "../src/lib/retailer-order-pagination";

describe("retailer order pagination", () => {
 it("uses a stable page size", () => {
  expect(RETAILER_ORDERS_PAGE_SIZE).toBe(20);
 });
 it("accepts positive integer page values", () => {
  expect(parseRetailerOrdersPage("1")).toBe(1);
  expect(parseRetailerOrdersPage("12")).toBe(12);
  expect(parseRetailerOrdersPage(["3", "4"])).toBe(3);
 });
 it("falls back to the first page for invalid values", () => {
  for (const value of [undefined, "", "0", "-1", "1.5", "abc", "999999999999999999999"]) {
   expect(parseRetailerOrdersPage(value)).toBe(1);
  }
 });
});
