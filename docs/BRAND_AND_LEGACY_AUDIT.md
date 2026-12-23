# Zawada branding and legacy reference audit

Status: source-level inventory expanded; user-visible legacy branding remains to be corrected and tested. No runtime files, integrations, routes, assets, migrations or database identifiers have been changed or removed. GitHub code search indexes the default branch; this inventory is not a full case-insensitive scan of every tracked file.

## Canonical identity and confirmed correct UI

- `src/app/layout.tsx` uses Arabic RTL, metadata `زوّادة | Zawada`, application name `زوّادة`, and `/zawada-mark.svg`.
- `src/app/(retailer)/retailer/layout.tsx` passes `brand="زوّادة"` to the shared workspace and has Arabic navigation labels.
- `src/components/zawada-auth-hero.tsx` displays `زوّادة` in the authentication hero.

## Actionable visible legacy brand

- **UI text to replace:** `src/app/(admin)/admin/warehouse/reports/delivery-proofs/page.tsx` renders `<strong>JIT FMCG Palestine</strong>` in the report header. Replace the visible string with `زوّادة` in a dedicated reviewed code change, then validate printed reports and snapshots. This is a visible brand, not an API identifier.

## Preserve: functional and styling references

- **CSS and imports:** `src/app/layout.tsx` imports `(auth)/login/hasad-login.css`; admin, accounting, driver and retailer layouts import `hasad-reference.css` and/or `HasadWorkspace`. `hasad-workspace.tsx`, `zawada-brand.css`, `workspace-mobile.css`, `zawada.css`, login components and purchase cart contain active `hasad-*` CSS classes. These are not visible brand text; do not mass-rename.
- **Database schema:** retailer campaigns and favorites query `HasadCampaign` and `HasadFavorite`. Keep table names until a separately reviewed schema migration and compatibility plan.
- **Security domain separation:** `src/lib/password-reset-policy.ts` uses `hasad:password-reset:v1` in HMAC input; `src/lib/auth-credential-version.ts` uses `hasad:credential-version:v1`. Renaming either would change security-derived values; do not treat these as cosmetic strings.
- **Operational identifier:** `src/app/api/health/route.ts` uses `jit-fmcg-palestine` as `SERVICE`. This is not UI copy; assess monitoring consumers before changing it.
- **Not a brand match:** `jitterMs` in `src/lib/prisma-errors.ts` is an unrelated technical term.
- **Active CSS:** `src/app/hasad-reference.css` is imported by several layouts; it is not an orphan based on filename alone.

## Old files pending consumer audit

`retailer-preview.html`, `stop`, preview PNGs, and old-named files exist in the repository root. Their existence does not establish that they are obsolete. Do not delete before identifying consumers and ownership.

## Naming and change policy

1. User-visible brand: `زوّادة` (English: `Zawada`). Preserve consistent navigation, titles, reports, metadata, notifications and help text.
2. Classify each legacy occurrence as visible copy, CSS selector, import, historical document, integration, route, environment variable, database schema, security domain or monitoring identifier.
3. Replace only verified visible copy. Never bulk-replace identifiers or rename migrations, database tables, routes or HMAC domains for branding purposes.
4. Keep PR #151 draft until code changes and all relevant checks pass; do not merge automatically.

## Remaining checks

- Perform a complete tracked-file, case-insensitive inventory for `JIT`, `Hasad`, `hasad`, `زوادة`, `زوّادة`, `Zawada` beyond the GitHub default-branch search results.
- Inspect admin, accounting, driver and retailer UI in a running environment, including login, error/loading states, printed reports, browser metadata, images and mobile RTL.
- Apply and review the report-header text fix; run TypeScript, ESLint, Vitest, Playwright/report snapshots, CodeQL and Gitleaks on the exact commit. Attach GitHub Actions run IDs.
- Audit root preview artifacts and update operations docs only after checking actual runtime behavior. Do not use Docker or Vercel, and do not modify production settings or secrets.

## Release gate

Brand cleanup is **not complete**. This audit is evidence of source inspection only, not a successful UI run or deployment approval.
