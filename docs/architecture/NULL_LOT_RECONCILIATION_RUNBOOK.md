# NULL-lot reconciliation and migration approval

1. Run `scripts/null-lot-preflight.mjs` against the intended database with read-only credentials via `ZAWADA_NULL_LOT_AUDIT_DATABASE_URL`. Save the JSON report securely; it includes balance identities and related movement aggregates. A nonzero exit code blocks migration.
2. For each duplicate balance identity, compare individual row IDs, quantities, versions and movement audit. For each duplicate allocation identity, compare reserved/picked quantities and fulfillment status. Have the warehouse owner decide whether to consolidate, reverse or quarantine. Do not automatically delete or sum rows.
3. Verify the actual PostgreSQL server version is >=15 and rerun preflight until both duplicate groups are empty. Review concurrent writes during rollout.
4. Rehearse `prisma/migration-proposals/null_lot_unique_not_distinct.sql` on a disposable restored copy and run the dedicated concurrency test. The proposal is not part of Prisma's deployable migration directory.
5. After explicit approval, prepare a separate production migration PR, assess index locking and deploy sequencing, rerun preflight immediately before deployment, and execute through approved CI/CD. Preserve a backup and a rollback plan.

No live database was accessed, no duplicates were reconciled, and no production migration was applied by this change.
