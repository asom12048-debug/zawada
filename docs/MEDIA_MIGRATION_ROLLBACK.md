# Database media migration and rollback

## Safe migration

1. Back up PostgreSQL and verify the backup can be restored.
2. Set `OBJECT_MEDIA_ROOT` to a dedicated private, backed-up filesystem mount.
3. Run `npm run media:migrate -- --dry-run` in an isolated environment.
4. Run `npm run media:migrate` to copy and checksum product, brand, gallery and field-shop media.
5. Re-run the migration; it is idempotent and only overwrites the same stable object key.
6. Verify object counts and SHA-256 checksums outside the application before enabling object-first reads.

The migration never deletes PostgreSQL rows or blobs. Product, brand, gallery and field-shop routes continue to fall back to the database when an object is absent.

## Stable keys

- Product: `zawada/media/product/<product-id>`
- Brand: `zawada/media/brand/<brand>`
- Gallery: `zawada/media/gallery/<product-id>-<gallery-id>`
- Field shop: `zawada/media/field-shop/<store-id>`

Keys reject path separators. Object files and their MIME/checksum sidecars are mode `0600`.

## Rollback

Remove `OBJECT_MEDIA_ROOT` or stop serving the private object mount. Existing routes automatically fall back to PostgreSQL media. Do not delete PostgreSQL media until restore testing and checksum evidence are complete.

If a rollback corrupts or removes object files, restore only from the verified object backup and re-run migration; the database copy remains the source of truth until migration evidence is approved.
