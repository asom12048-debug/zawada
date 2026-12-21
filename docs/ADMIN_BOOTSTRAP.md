# One-time administrator bootstrap

Run only by an authorized operator against the intended database, after migrations and backups are verified. This is **not** a deployment hook and is not a replacement for an admin-only staff-management interface.

1. Supply `DATABASE_URL`, `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_NAME`, and `BOOTSTRAP_ADMIN_PASSWORD` through your secure secret-management mechanism. Do not put credentials in source control or shell history.
2. Set `CONFIRM_ADMIN_BOOTSTRAP=YES` for this single invocation.
3. Execute `npx tsx scripts/bootstrap-admin.ts` in the trusted runtime with generated Prisma Client and database connectivity.
4. Remove the temporary bootstrap environment variables and verify that the administrator can authenticate.

Safety properties: refuses to run without explicit confirmation; requires a 16-128 character password; refuses to create another administrator or overwrite an existing email; serializes concurrent bootstrap attempts using a PostgreSQL advisory transaction lock; never prints the password.

The bootstrap does not yet enforce password rotation at first login. Do not consider pilot onboarding complete until that separate control and staff account management are implemented and tested.
