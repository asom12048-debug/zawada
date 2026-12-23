import { describe, expect, it, vi } from 'vitest';
import { reserveOrderUnified, type UnifiedReservationTransaction, type UnifiedReservationTransactionRunner } from './unified-reservation';

const command = { orderId: 'order', warehouseId: 'warehouse', actorId: 'actor', idempotencyKey: 'request' };
const allocation = { fulfillmentId: 'fulfillment', orderItemId: 'item', productId: 'product', locationId: 'location', lotId: null, reservedQuantity: 3, pickedQuantity: 0 };
const ownership = { fulfillmentId: 'fulfillment', warehouseId: 'warehouse', orderItemId: 'item', productId: 'product', locationId: 'location', locationWarehouseId: 'warehouse', lotId: null, lotWarehouseId: null, lotProductId: null, lotBlocked: false, lotExpiresAt: null };
const plan = { lines: [{ orderItemId: 'item', productId: 'product', orderedQuantity: 3 }], allocations: [{ allocation, ownership }] };
function fixture(overrides: Partial<UnifiedReservationTransaction> = {}) {
  const tx: UnifiedReservationTransaction = {
    findExisting: vi.fn(async () => null), plan: vi.fn(async () => plan), lockAndValidate: vi.fn(async () => true),
    createFulfillment: vi.fn(async () => 'fulfillment'), applyAllocation: vi.fn(async () => {}), finalize: vi.fn(async () => {}), ...overrides,
  };
  const serializable = vi.fn(async <T>(work: (tx: UnifiedReservationTransaction) => Promise<T>): Promise<T> => work(tx));
  return { tx, runner: { serializable } as UnifiedReservationTransactionRunner, serializable };
}
describe('unified reservation transaction boundary', () => {
  it('executes every write in one transaction callback', async () => {
    const f = fixture();
    await expect(reserveOrderUnified(command, f.runner)).resolves.toEqual({ fulfillmentId: 'fulfillment', status: 'reserved' });
    expect(f.serializable).toHaveBeenCalledOnce();
    expect(f.tx.applyAllocation).toHaveBeenCalledOnce();
    expect(f.tx.finalize).toHaveBeenCalledOnce();
  });
  it('returns replay without planning or writing', async () => {
    const f = fixture({ findExisting: vi.fn(async () => ({ fulfillmentId: 'old', status: 'reserved' as const })) });
    await expect(reserveOrderUnified(command, f.runner)).resolves.toMatchObject({ status: 'already_reserved' });
    expect(f.tx.plan).not.toHaveBeenCalled();
    expect(f.tx.createFulfillment).not.toHaveBeenCalled();
  });
  it('rejects an invalid allocation before any write', async () => {
    const f = fixture({ plan: vi.fn(async () => ({ ...plan, allocations: [{ allocation: { ...allocation, pickedQuantity: 4 }, ownership }] })) });
    await expect(reserveOrderUnified(command, f.runner)).rejects.toThrow('invalid picked quantity');
    expect(f.tx.createFulfillment).not.toHaveBeenCalled();
  });
  it('uses one validation timestamp for multiple allocations', async () => {
    const second = { allocation: { ...allocation, locationId: 'other-location' }, ownership: { ...ownership, locationId: 'other-location' } };
    const f = fixture({ plan: vi.fn(async () => ({ ...plan, allocations: [
      { allocation: { ...allocation, reservedQuantity: 1 }, ownership },
      { ...second, allocation: { ...second.allocation, reservedQuantity: 2 } },
    ] })) });
    const now = vi.fn(() => new Date('2026-01-01T00:00:00.000Z'));
    await expect(reserveOrderUnified(command, f.runner, now)).resolves.toMatchObject({ status: 'reserved' });
    expect(now).toHaveBeenCalledOnce();
    expect(f.tx.applyAllocation).toHaveBeenCalledTimes(2);
  });
  it('does not write when locked stock is insufficient', async () => {
    const f = fixture({ lockAndValidate: vi.fn(async () => false) });
    await expect(reserveOrderUnified(command, f.runner)).resolves.toMatchObject({ status: 'insufficient_stock' });
    expect(f.tx.createFulfillment).not.toHaveBeenCalled();
  });
  it('propagates failed movement writes without finalizing', async () => {
    const f = fixture({ applyAllocation: vi.fn(async () => { throw new Error('movement failed'); }) });
    await expect(reserveOrderUnified(command, f.runner)).rejects.toThrow('movement failed');
    expect(f.tx.finalize).not.toHaveBeenCalled();
  });
});
