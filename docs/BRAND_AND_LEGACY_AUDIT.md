# Zawada branding and legacy reference audit

Status: partial, non-destructive audit. No legacy code, routes, assets, migrations or integration identifiers have been removed. This document does not claim a repository-wide exhaustive search or passing CI.

## Confirmed inspection

- `src/app/layout.tsx` already sets Arabic RTL, the visible metadata title `زوّادة | Zawada`, application name `زوّادة`, and `/zawada-mark.svg`. Preserve these as the canonical user-facing identity.
- The root layout imports `src/app/(auth)/login/hasad-login.css`. This is an **active dependency**, not an unused file. Do not delete or rename it without updating its import and testing login rendering.
- `src/app/hasad-reference.css` exists. Its name alone is not evidence that it is unused; trace imports before touching it.
- `src/app/zawada-brand.css` and `src/app/zawada-theme.css` exist and are imported by the root layout. Preserve them.
- `retailer-preview.html`, `stop`, preview PNGs, and old-named files exist in the repository root. Their existence alone does not prove they are obsolete; determine consumers and purpose before any deletion.
- `docs/ZAWADA_LAUNCH_PRIORITY.md` explicitly calls for inventorying JIT/hasad in UI, metadata, docs and CSS before renaming. This is still an open release task.

## Naming policy

1. User-visible brand: `زوّادة` (English: `Zawada`). Keep the same spelling in navigation, login, page titles, metadata, notifications and help text.
2. Treat `JIT`, `Hasad` and `hasad` as **potentially functional identifiers** until each reference is classified: visible copy, historical documentation, third-party integration, CSS selector, import path, database name, route, environment variable or API contract.
3. Change verified user-visible legacy copy only after checking its page context. Never mass-replace code identifiers, integration names, migration filenames, database values or external contracts.
4. Do not delete files solely because of old names. Record references, ownership, runtime usage and tests first.

## Work remaining before claiming completion

- Run a complete case-insensitive tracked-file inventory for `JIT`, `Hasad`, `hasad`, `زوادة`, `زوّادة` and `Zawada`; categorize each match and identify owners.
- Inspect all role-specific pages and navigation (admin, accountant, driver, retailer), login, error/loading states, browser metadata, images and mobile RTL.
- Replace only verified visible copy in small reviewed batches. Preserve API paths, imports, CSS selectors, database migrations and integration contracts unless a separate migration is approved.
- Verify links and usage of root preview artifacts and `stop`; do not remove without evidence.
- Run TypeScript, ESLint, Vitest, Playwright (including login and mobile RTL), CodeQL and Gitleaks on the final commit; attach GitHub Actions evidence.
- Update deployment/operations docs only after checking actual runtime behavior and supported platform configuration. No Docker or Vercel assumptions; do not touch production settings.

## Release gate

Brand cleanup is **in progress**, not complete. No deployment or merge should be based on this audit alone.
