# PR #140 PostgreSQL failure diagnosis

The `Two real orders to settlement / PostgreSQL` job returned HTTP 503 `RESERVATION_MIGRATION_REQUIRED` at reserve, because the unified route now queries `ReservationIdempotency`, but the table existed only as `prisma/migration-proposals/reservation_idempotency_identity.sql` and not in the migrations run by `npm run db:deploy`.

Fix on this draft branch: add the same reviewed table definition as `prisma/migrations/20261223084500_reservation_idempotency_identity/migration.sql`. `scripts/migrate.ts` discovers sorted migration directories and applies each `migration.sql` in a transaction. This fixes schema installation for freshly migrated disposable PostgreSQL databases; CI must confirm it.

This **does not** migrate legacy reservations. Existing `OrderFulfillment` rows without trusted identity still fail closed. Do not merge/deploy to a populated environment until a separately reviewed historical reconciliation and rollback strategy is complete. Never manufacture an old idempotency key.
