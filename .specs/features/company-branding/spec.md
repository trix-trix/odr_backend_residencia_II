# Company Branding and White-Labeling Specification

## Problem Statement

Each tenant company currently stores only legal identity (`slug`, `legal_name`, `trade_name`, `cpf_cnpj`) in the `company` table, with no configuration table or branding API. Partner companies cannot customize their logo, institutional colors, terms of use, or support contact channels, leaving every tenant with identical generic branding.

## Goals

- [ ] Persist per-company branding and institutional settings in `company_config` (`company_id` unique, `version`, `company_isolation` RLS).
- [ ] Expose public `GET /api/company/config` (and `GET /api/company/branding/logo`) plus admin `PUT /api/admin/company/config` and presigned logo upload endpoints (`POST /api/admin/company/logo/upload-url`, `POST /api/admin/company/logo/confirm`) reusing `app.storage`.
- [ ] Apply tenant colors (`--brand-primary`, `--brand-secondary`) and logo dynamically in `apps/web` when switching companies, and provide `/administracao/empresa` for administrators.

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
| --- | --- |
| Custom company domains (DNS/CNAME mapping) | Requires proxy/TLS and multi-company cookie redesign (open decision in `TODO.md`) |
| Arbitrary custom CSS / HTML injection | Security risk (XSS/CSS injection); only strictly validated `#RRGGBB` hex colors and plain-text terms are supported |
| Per-company configurable SLA durations | Deferred follow-up extension once `company_config` exists |

---

## Assumptions & Open Questions

Every ambiguity is resolved or recorded here - nothing is left silently unclear.

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Logo storage mechanism | Direct upload via existing `app.storage` presigned URL flow (`companies/<companyId>/branding/logo`), PNG/WebP/JPEG up to 2 MB, verified by magic bytes on confirm | Confirmed by user; avoids broken external URLs and SSRF/tracking-pixel risks | y |
| Unconfigured company defaults | `GET /api/company/config` returns `{ hasLogo: false, logoUrl: null, primaryColor: null, secondaryColor: null, termsOfUse: null, supportEmail: null, supportPhone: null }` with `200` even if no `company_config` row exists yet | Prevents 404 errors on newly created tenants | y |
| Logo public delivery | `GET /api/company/branding/logo` uses `config: { access: 'public', company: 'query' }` (reading `?company=<slug>` when `X-Company` header is absent, same pattern as attachment content) and redirects (`302`) to a short-lived signed storage URL | Lets `<img src="/api/company/branding/logo?company=...">` load cleanly without custom headers | y |
| Audit logging of config changes | `PUT /api/admin/company/config` appends a `CONFIG_UPDATED` event to `audit_log` (when Feature 6 is present) | Preserves LGPD/admin traceability | y |

**Open questions:** none - all resolved or logged above.

---

## Implicit-Requirement Dimensions Sweep

| Dimension | Resolution |
| --- | --- |
| Input validation & bounds | `primaryColor` / `secondaryColor` validated strictly against `/^#[0-9a-fA-F]{6}$/`; `termsOfUse` <= 20,000 chars; `supportEmail` valid email <= 254; `supportPhone` <= 30; logo content type in `{image/png, image/jpeg, image/webp}` and size 1..2,097,152 bytes (2 MB) verified by magic bytes on confirm. |
| Failure / partial-failure states | Confirming a logo checks stored object size and magic bytes before updating `company_config.logoStorageKey`; rejected uploads are deleted from storage in a separate non-rolling-back cleanup call (same pattern as `modules/attachments`). |
| Idempotency / retry / duplicate handling | `PUT /api/admin/company/config` upserts the single `company_config` row per company (`ON CONFLICT (company_id) DO UPDATE`) with optimistic locking when updating an existing row. |
| Auth boundaries & rate limits | `GET /api/company/config` and `GET /api/company/branding/logo` are `access: 'public'` (scoped by `X-Company` / `?company=`). All `/api/admin/company/*` write routes require `INSTALLATION_CONFIGURE` + CSRF; logo upload URL endpoint uses account rate limit. |
| Concurrency / ordering | `UNIQUE (company_id)` guarantees at most one config row per tenant; `version` prevents lost updates (`409`). |
| Data lifecycle / expiry | Replacing a logo deletes the superseded storage object after commit (best-effort cleanup). |
| Observability | Storage errors logged as class names only via existing `guardStorage`; config changes audited. |
| External-dependency failure | Storage upload/confirm failures return sanitized 500 via `errors` plugin without corrupting `company_config`. |
| State-transition integrity | `logoStorageKey` is only persisted after `confirm` validates bytes and magic header. |

---

## User Stories

### P1: Company Config Schema, Public Read & Admin Update ⭐ MVP

**User Story**: As a company administrator, I want to configure my company's colors, terms of use, and support channels so that visitors and consumers see our official brand identity.

**Why P1**: Core multi-tenant white-labeling capability.

**Acceptance Criteria**:

1. The system SHALL persist `company_config` (`company_id` unique, `version`, `primary_color`, `secondary_color`, `terms_of_use`, `support_email`, `support_phone`, `logo_storage_key`, `updated_at`) with `company_isolation` RLS for `residencia_app`.
2. WHEN any visitor calls `GET /api/company/config` with a valid `X-Company` header THEN the system SHALL return `200` with `CompanyConfigResponse` (default null fields if not yet customized).
3. WHEN an administrator (`INSTALLATION_CONFIGURE`) sends `PUT /api/admin/company/config` with valid hex colors, terms, and support contacts THEN the system SHALL upsert `company_config` inside `withCompany` and return `200` with `CompanyConfigResponse`.
4. IF `PUT /api/admin/company/config` receives a non-hex color string (e.g., `red` or `url(...)`) THEN the system SHALL reject the request with `400 Bad Request`.

**Independent Test**: Call `GET /api/company/config` on a fresh company (null defaults), update via `PUT /api/admin/company/config` as Admin, verify updated values on `GET`, and verify Company B still sees its own defaults.

---

### P1: Presigned Logo Upload & Public Delivery ⭐ MVP

**User Story**: As a company administrator, I want to upload my company logo (PNG, JPEG, or WebP up to 2 MB) directly to storage so that it displays reliably across the portal.

**Why P1**: Completes white-label visual branding using the platform's existing `Storage` architecture.

**Acceptance Criteria**:

1. WHEN an administrator (`INSTALLATION_CONFIGURE`) sends `POST /api/admin/company/logo/upload-url` with valid `contentType` (`image/png | image/jpeg | image/webp`) and `sizeBytes` (1..2,097,152) THEN the system SHALL return `201` with a presigned upload URL targeting `companies/<companyId>/branding/logo-<uuid>`.
2. WHEN the administrator confirms via `POST /api/admin/company/logo/confirm` after PUTting the bytes to storage THEN the system SHALL verify exact size and image magic bytes, update `company_config.logoStorageKey`, remove any previous logo object, and return `200` with `CompanyConfigResponse`.
3. IF the uploaded file's magic bytes do not match PNG/JPEG/WebP or size exceeds 2 MB THEN the system SHALL delete the object and return `415 Unsupported Media Type` or `413 Payload Too Large`.
4. WHEN a browser requests `GET /api/company/branding/logo?company=<slug>` for a company with a confirmed logo THEN the system SHALL return `302 Found` redirecting to a short-lived signed storage URL (or `404 Not Found` if no logo is set).

**Independent Test**: Request upload URL, PUT a valid PNG, confirm, verify `GET /api/company/branding/logo?company=<slug>` returns `302`, and verify uploading a disguised text file returns `415`.

---

### P2: Dynamic Tenant Theme & `/administracao/empresa` UI in `apps/web`

**User Story**: As a consumer or administrator, I want the web app to automatically apply the active company's logo and colors and let administrators edit them on `/administracao/empresa`.

**Why P2**: Brings white-labeling to life in the browser.

**Acceptance Criteria**:

1. WHEN `apps/web` loads a company via `X-Company` THEN a branding provider SHALL fetch `GET /api/company/config` and apply `--brand-primary` and `--brand-secondary` CSS custom properties (clearing them on company switch) and render the company logo in the header when present.
2. WHEN an administrator opens `/administracao/empresa` THEN the UI SHALL allow picking hex colors, editing terms/support contacts, and uploading a logo via the presigned flow.

**Independent Test**: Render the branding provider and `/administracao/empresa` form in Vitest/Testing Library and verify CSS variables update and upload/save mutations execute cleanly.

---

## Edge Cases

- IF a non-admin staff member or consumer calls `PUT /api/admin/company/config` or logo upload/confirm routes THEN the system SHALL return `403 Forbidden`.
- IF `GET /api/company/branding/logo` is called for an unknown or disabled company THEN the system SHALL return `404 Company not found`.
- IF `POST /api/admin/company/logo/confirm` is called with a storage key outside `companies/<companyId>/branding/` THEN the system SHALL return `400 Bad Request` (preventing cross-tenant key injection).

---

## Requirement Traceability

| Requirement ID | Story | Phase | Status |
| --- | --- | --- | --- |
| BRAND-01 | P1: `company_config` Schema, Migration, RLS & Contracts | Design | Pending |
| BRAND-02 | P1: Public `GET /api/company/config` & Admin `PUT /api/admin/company/config` | Design | Pending |
| BRAND-03 | P1: Presigned Logo Upload, Magic-Byte Confirm & Public `302` Delivery | Design | Pending |
| BRAND-04 | P2: Web Branding Provider & `/administracao/empresa` Form | Design | Pending |

**Coverage:** 4 total, 4 mapped to design/tasks, 0 unmapped.

---

## Success Criteria

- [ ] `company_config` enforces `company_isolation` RLS (`tenancy.integration.test.ts` passes).
- [ ] Logo upload reuses `app.storage` (works identically with local storage and S3) with strict magic-byte validation.
- [ ] Switching companies updates logo and CSS theme variables cleanly in `apps/web`.
- [ ] Full monorepo gate (`pnpm typecheck && pnpm lint && pnpm build && pnpm test`) passes with zero regressions.
