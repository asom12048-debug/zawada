import { describe, expect, it } from "vitest";
import { applyInventoryCommand, assertStockState, emptyStock, physicalOnHand, InventoryRuleError } from "@/lib/inventory-domain";

describe("inventory domain", () => {
  it("moves stock through receipt, reservation, picking, loading and delivery", () => {
    let stock = applyInventoryCommand(emptyStock(), { type: "RECEIVE", quantity: 100 });
    stock = applyInventoryCommand(stock, { type: "RESERVE", quantity: 20 });
    stock = applyInventoryCommand(stock, { type: "PICK", quantity: 20 });
    stock = applyInventoryCommand(stock, { type: "LOAD", quantity: 20 });
    stock = applyInventoryCommand(stock, { type: "DELIVER", quantity: 18 });
    stock = applyInventoryCommand(stock, { type: "RETURN_TO_QUARANTINE", quantity: 2 });

    expect(stock).toEqual({ AVAILABLE: 80, RESERVED: 0, PICKED: 0, LOADED: 0, QUARANTINE: 2, DAMAGED: 0 });
    expect(physicalOnHand(stock)).toBe(82);
  });

  it("never allows overselling", () => {
    const stock = applyInventoryCommand(emptyStock(), { type: "RECEIVE", quantity: 5 });
    expect(() => applyInventoryCommand(stock, { type: "RESERVE", quantity: 6 })).toThrow(InventoryRuleError);
  });

  it("requires returned goods to pass through quarantine", () => {
    let stock = applyInventoryCommand(emptyStock(), { type: "RECEIVE", quantity: 10 });
    stock = applyInventoryCommand(stock, { type: "RESERVE", quantity: 2 });
    stock = applyInventoryCommand(stock, { type: "PICK", quantity: 2 });
    stock = applyInventoryCommand(stock, { type: "LOAD", quantity: 2 });
    stock = applyInventoryCommand(stock, { type: "RETURN_TO_QUARANTINE", quantity: 2 });
    stock = applyInventoryCommand(stock, { type: "DAMAGE_FROM_QUARANTINE", quantity: 1 });
    stock = applyInventoryCommand(stock, { type: "RESTOCK_FROM_QUARANTINE", quantity: 1 });

    expect(stock.AVAILABLE).toBe(9);
    expect(stock.DAMAGED).toBe(1);
    expect(stock.QUARANTINE).toBe(0);
  });

  it.each([0, -1, 1.5, Number.MAX_SAFE_INTEGER + 2, NaN, Infinity])("rejects invalid quantity %s", quantity => {
    expect(() => applyInventoryCommand(emptyStock(), { type: "RECEIVE", quantity })).toThrow(InventoryRuleError);
  });
  it("rejects overflow on receiving stock", () => {
    const state = { ...emptyStock(), AVAILABLE: Number.MAX_SAFE_INTEGER };
    expect(() => applyInventoryCommand(state, { type: "RECEIVE", quantity: 1 })).toThrow(InventoryRuleError);
  });

  it("rejects overflow when moving stock into a nearly full bucket", () => {
    const state = { ...emptyStock(), AVAILABLE: 2, RESERVED: Number.MAX_SAFE_INTEGER };
    expect(() => applyInventoryCommand(state, { type: "RESERVE", quantity: 1 })).toThrow(InventoryRuleError);
    expect(state.AVAILABLE).toBe(2);
  });

  it("rejects invalid source states before mutation", () => {
    const state = { ...emptyStock(), AVAILABLE: -1 };
    expect(() => assertStockState(state)).toThrow(InventoryRuleError);
    expect(() => applyInventoryCommand(state, { type: "RECEIVE", quantity: 1 })).toThrow(InventoryRuleError);
  });

  it("rejects unsafe aggregate on-hand totals", () => {
    const state = { ...emptyStock(), AVAILABLE: Number.MAX_SAFE_INTEGER, RESERVED: 1 };
    expect(() => physicalOnHand(state)).toThrow(InventoryRuleError);
  });

});
