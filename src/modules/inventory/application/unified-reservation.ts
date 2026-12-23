import { assertAllocationTotals, validateAllocation, type AllocationCandidate, type AllocationOwnership } from '../domain/fulfillment-allocation';

/** Transaction-scoped orchestration only. No independent commits, I/O or production route wiring. */
export type UnifiedReservationCommand = Readonly<{
  orderId: string;
  warehouseId: string;
  actorId: string;
  idempotencyKey: string;
}>;
export type ReservationLine = Readonly<{
  orderItemId: string;
  productId: string;
  orderedQuantity: number;
}>;
export type PlannedAllocation = Readonly<{
  allocation: AllocationCandidate;
  ownership: AllocationOwnership;
}>;
export type ReservationPlan = Readonly<{
  lines: readonly ReservationLine[];
  allocations: readonly PlannedAllocation[];
}>;
export type UnifiedReservationResult = Readonly<{
  fulfillmentId: string;
  status: 'reserved' | 'already_reserved' | 'insufficient_stock';
}>;

export interface UnifiedReservationTransaction {
  /** Must reject a replay if the immutable request identity differs. */
  findExisting(command: UnifiedReservationCommand): Promise<UnifiedReservationResult | null>;
  /** Must read a consistent snapshot of eligible, non-expired stock and order lines. */
  plan(command: UnifiedReservationCommand): Promise<ReservationPlan | null>;
  /** Must lock/revalidate ALL planned stock rows before the first write. */
  lockAndValidate(plan: ReservationPlan, command: UnifiedReservationCommand): Promise<boolean>;
  createFulfillment(command: UnifiedReservationCommand): Promise<string>;
  /** Writes AVAILABLE, RESERVED, allocation and paired movements using this transaction. */
  applyAllocation(fulfillmentId: string, item: PlannedAllocation, command: UnifiedReservationCommand, index: number): Promise<void>;
  /** Checks ledger/allocation reconciliation and sets final RESERVED status. */
  finalize(fulfillmentId: string, plan: ReservationPlan): Promise<void>;
}
export interface UnifiedReservationTransactionRunner {
  /** Serializable, bounded full-transaction retries; no external effects inside work. */
  serializable<T>(work: (tx: UnifiedReservationTransaction) => Promise<T>): Promise<T>;
}

export async function reserveOrderUnified(command: UnifiedReservationCommand, runner: UnifiedReservationTransactionRunner, now: () => Date = () => new Date()): Promise<UnifiedReservationResult> {
  if ([command.orderId, command.warehouseId, command.actorId, command.idempotencyKey].some(value => !value.trim())) throw new Error('reservation identity missing');
  return runner.serializable(async tx => {
    const existing = await tx.findExisting(command);
    if (existing) return { ...existing, status: 'already_reserved' };
    const plan = await tx.plan(command);
    if (!plan) return { fulfillmentId: '', status: 'insufficient_stock' };
    if (plan.lines.length === 0 || plan.allocations.length === 0) throw new Error('empty reservation plan');
    const lineIds = new Set<string>();
    for (const line of plan.lines) {
      if (lineIds.has(line.orderItemId)) throw new Error('duplicate order item');
      lineIds.add(line.orderItemId);
      const items = plan.allocations.filter(item => item.allocation.orderItemId === line.orderItemId);
      if (items.some(item => item.allocation.productId !== line.productId)) throw new Error('product mismatch');
      assertAllocationTotals(line.orderedQuantity, items.map(item => item.allocation));
    }
    if (plan.allocations.some(item => !lineIds.has(item.allocation.orderItemId))) throw new Error('orphan allocation');
    const keys = new Set<string>();
    // Use one snapshot for all expiry checks within this transaction attempt.
    const validationTime = now();
    for (const item of plan.allocations) {
      validateAllocation(item.allocation, item.ownership, validationTime);
      if (item.ownership.warehouseId !== command.warehouseId) throw new Error('warehouse mismatch');
      const key = JSON.stringify([item.allocation.orderItemId, item.allocation.locationId, item.allocation.lotId]);
      if (keys.has(key)) throw new Error('duplicate allocation identity');
      keys.add(key);
    }
    if (!(await tx.lockAndValidate(plan, command))) return { fulfillmentId: '', status: 'insufficient_stock' };
    const fulfillmentId = await tx.createFulfillment(command);
    if (!fulfillmentId.trim()) throw new Error('missing fulfillment ID');
    for (const [index, item] of plan.allocations.entries()) await tx.applyAllocation(fulfillmentId, item, command, index);
    await tx.finalize(fulfillmentId, plan);
    return { fulfillmentId, status: 'reserved' };
  });
}
