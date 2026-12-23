import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ reserve: vi.fn(), requireRole: vi.fn() }));
vi.mock('@/modules/inventory/infrastructure/unified-orders-route-cutover', () => ({ reserveViaUnifiedOrdersRoute: mocks.reserve }));
vi.mock('@/lib/authorize', async importOriginal => {
  const original = await importOriginal<typeof import('@/lib/authorize')>();
  return { ...original, requireRole: mocks.requireRole };
});
import { POST } from '../../src/app/api/admin/warehouse/orders/[orderId]/reserve/route';

const orderId = 'ck1234567890123456789012';
const warehouseId = 'ck2234567890123456789012';
const idempotencyKey = 'a4a6cf14-7d25-40e8-9607-f33c69a0df21';
const trackedId = 'e78b07a6-6f19-4f36-96a9-f9df7ef72b20';
const context = { params: Promise.resolve({ orderId }) };
function request() {
  const origin = ['http:', '', 'localhost'].join('/');
  return new Request(origin + '/api/admin/warehouse/orders/' + orderId + '/reserve', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ warehouseId, idempotencyKey }),
  });
}
function delegatedResponse(status: number, code?: string) {
  const payload = code
    ? { ok: false, error: { code, message: 'Reservation unavailable' }, requestId: trackedId }
    : { ok: true, data: { id: 'fulfillment', status: 'RESERVED', replayed: false }, requestId: trackedId };
  return Response.json(payload, { status, headers: { 'x-request-id': trackedId } });
}

describe('unified reservation route response delegation', () => {
  beforeEach(() => {
    mocks.reserve.mockReset();
    mocks.requireRole.mockReset();
    mocks.requireRole.mockResolvedValue({ user: { id: 'admin' } });
  });
  it.each([
    [200, undefined],
    [409, 'INSUFFICIENT_STOCK'],
    [503, 'RESERVATION_MIGRATION_REQUIRED'],
  ] as const)('preserves delegated HTTP %i and request tracking', async (status, code) => {
    mocks.reserve.mockResolvedValueOnce(delegatedResponse(status, code));
    const response = await POST(request(), context);
    expect(mocks.reserve).toHaveBeenCalledWith(expect.any(Request), { orderId, warehouseId, actorId: 'admin', idempotencyKey });
    expect(response.status).toBe(status);
    const json = await response.json();
    expect(response.headers.get('x-request-id')).toBe(trackedId);
    expect(json.requestId).toBe(trackedId);
    expect(json.ok).toBe(code === undefined);
    if (code) expect(json.error.code).toBe(code);
    else expect(json.data.status).toBe('RESERVED');
  });
});
