import { describe, expect, it } from "vitest";
import { applyInventoryCommand, assertStockState, emptyStock, InventoryRuleError, physicalOnHand, type StockState } from "@/lib/inventory-domain";

function loadedStock(quantity: number): StockState {
  let state = applyInventoryCommand(emptyStock(), { type: "RECEIVE", quantity });
  state = applyInventoryCommand(state, { type: "RESERVE", quantity });
  state = applyInventoryCommand(state, { type: "PICK", quantity });
  return applyInventoryCommand(state, { type: "LOAD", quantity });
}

describe("partial delivery and returns inventory rules", () => {
  it("delivers part of a load and quarantines all returned units without silently restocking", () => {
    let state = loadedStock(10);
    state = applyInventoryCommand(state, { type: "DELIVER", quantity: 6 });
    expect(state.LOADED).toBe(4);
    expect(physicalOnHand(state)).toBe(4);
    state = applyInventoryCommand(state, { type: "RETURN_TO_QUARANTINE", quantity: 4 });
    expect(state).toEqual({ AVAILABLE: 0, RESERVED: 0, PICKED: 0, LOADED: 0, QUARANTINE: 4, DAMAGED: 0 });
    expect(physicalOnHand(state)).toBe(4);
    assertStockState(state);
  });

  it("returns only inspected good units to available and moves damaged units separately", () => {
    let state = loadedStock(10);
    state = applyInventoryCommand(state, { type: "DELIVER", quantity: 6 });
    state = applyInventoryCommand(state, { type: "RETURN_TO_QUARANTINE", quantity: 4 });
    state = applyInventoryCommand(state, { type: "DAMAGE_FROM_QUARANTINE", quantity: 1 });
    state = applyInventoryCommand(state, { type: "RESTOCK_FROM_QUARANTINE", quantity: 3 });
    expect(state).toEqual({ AVAILABLE: 3, RESERVED: 0, PICKED: 0, LOADED: 0, QUARANTINE: 0, DAMAGED: 1 });
    expect(physicalOnHand(state)).toBe(4);
    assertStockState(state);
  });

  it("rejects delivering more than loaded and preserves the previous immutable balance", () => {
    const state = loadedStock(5);
    expect(() => applyInventoryCommand(state, { type: "DELIVER", quantity: 6 })).toThrow(InventoryRuleError);
    expect(state.LOADED).toBe(5);
    expect(physicalOnHand(state)).toBe(5);
  });

  it("rejects returning more than the undelivered load", () => {
    const state = applyInventoryCommand(loadedStock(5), { type: "DELIVER", quantity: 4 });
    expect(() => applyInventoryCommand(state, { type: "RETURN_TO_QUARANTINE", quantity: 2 })).toThrow(InventoryRuleError);
    expect(state.LOADED).toBe(1);
    expect(state.QUARANTINE).toBe(0);
  });

  it("rejects releasing uninspected or excess quarantined goods", () => {
    let state = loadedStock(3);
    state = applyInventoryCommand(state, { type: "RETURN_TO_QUARANTINE", quantity: 3 });
    expect(() => applyInventoryCommand(state, { type: "RESTOCK_FROM_QUARANTINE", quantity: 4 })).toThrow(InventoryRuleError);
    expect(() => applyInventoryCommand(state, { type: "DAMAGE_FROM_QUARANTINE", quantity: 4 })).toThrow(InventoryRuleError);
    expect(state.QUARANTINE).toBe(3);
    expect(state.AVAILABLE).toBe(0);
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])("rejects invalid delivery or return quantity %s", quantity => {
    const state = loadedStock(5);
    expect(() => applyInventoryCommand(state, { type: "DELIVER", quantity })).toThrow(InventoryRuleError);
    expect(() => applyInventoryCommand(state, { type: "RETURN_TO_QUARANTINE", quantity })).toThrow(InventoryRuleError);
  });
});
