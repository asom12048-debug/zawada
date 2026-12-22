import { describe, expect, it } from "vitest";
import { hasCentPrecision, hasUnitCostPrecision } from "../src/lib/money-precision";

describe("money precision", () => {
  it.each([0.01, 1, 1.1, 1.23, 999999.99])("accepts exact cent amounts including floating-point representations (%s)", value => {
    expect(hasCentPrecision(value)).toBe(true);
  });
  it.each([0.001, 1.239, 12.345, Number.NaN, Number.POSITIVE_INFINITY])("rejects non-cent or non-finite amounts (%s)", value => {
    expect(hasCentPrecision(value)).toBe(false);
  });
});

describe("inventory unit-cost precision", () => {
  it.each([0.0001, 0.1234, 10.2501, 999999.9999])("accepts four-decimal unit costs (%s)", value => {
    expect(hasUnitCostPrecision(value)).toBe(true);
  });
  it.each([0.00001, 0.12345, Number.NaN])("rejects values beyond four decimal places (%s)", value => {
    expect(hasUnitCostPrecision(value)).toBe(false);
  });
});
