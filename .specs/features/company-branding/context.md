# Company Branding and White-Labeling Context

**Gathered:** 2026-11-26
**Spec:** `.specs/features/company-branding/spec.md`
**Status:** Ready for design

---

## Feature Boundary

Deliver per-company branding configuration (`company_config` table with RLS), public config & logo delivery endpoints, admin config update & presigned logo upload endpoints reusing `app.storage` (PNG/WebP/JPEG <= 2 MB), dynamic CSS variable theming, and `/administracao/empresa` in `apps/web`.

---

## Implementation Decisions

### Logo Storage
- Logos are uploaded directly to `app.storage` via presigned URLs (`companies/<companyId>/branding/logo-<uuid>`), limited to PNG/WebP/JPEG up to 2 MB and verified via magic bytes on confirmation. No external arbitrary `logoUrl` strings.
- Public delivery via `GET /api/company/branding/logo?company=<slug>` redirecting (`302`) to a short-lived signed storage URL.

### Styling Safety
- Only `#RRGGBB` hex strings are accepted for `primaryColor` and `secondaryColor`; no arbitrary CSS input.

### Agent's Discretion
- Exact CSS variable mapping into existing Tailwind v4 theme tokens in `apps/web`.

### Declined / Undiscussed Gray Areas → Assumptions
- None — all gray areas were resolved directly with the user.

---

## Specific References

- Existing storage & magic-byte helpers: `apps/api/src/modules/attachments/`, `apps/api/src/storage/`
- Existing company plugin (`company: 'query'` pattern): `apps/api/src/plugins/company.ts`

---

## Deferred Ideas

- Custom domains per company and multi-company concurrent cookies.
- Per-company configurable SLA durations inside `company_config`.
