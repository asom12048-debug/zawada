import type { UnifiedReservationTransaction, UnifiedReservationTransactionRunner } from '../application/unified-reservation';
import { withTransactionRetry } from '../../../lib/prisma-errors';

/** Prisma-compatible transaction boundary. The injected adapter MUST use only tx,
 * never the root client. Wired to the single Orders reserve API route; production
 * rollout still requires legacy identity reconciliation and staging approval.
 */
export interface PrismaSerializableClient<TClient> {
  $transaction<T>(work: (client: TClient) => Promise<T>, options: { isolationLevel: 'Serializable' }): Promise<T>;
}

export function createPrismaUnifiedTransactionRunner<TClient>(
  prisma: PrismaSerializableClient<TClient>,
  adapt: (client: TClient) => UnifiedReservationTransaction,
): UnifiedReservationTransactionRunner {
  return {
    serializable: <T>(work: (transaction: UnifiedReservationTransaction) => Promise<T>): Promise<T> =>
      withTransactionRetry(() => prisma.$transaction(async client => work(adapt(client)), { isolationLevel: 'Serializable' })),
  };
}
