# Company Branding and White-Labeling Design

**Spec**: `.specs/features/company-branding/spec.md`
**Status**: Approved

---

## Architecture Overview

Add a 1:1 `company_config` table protected by `company_isolation` RLS and extend `apps/api/src/modules/companies/` (or add `modules/branding/`) with public config/logo read routes and admin config/logo-upload routes reusing `app.storage` and the magic-byte sniffing utility from `modules/attachments/`.

```mermaid
flowchart TD
    WebTheme["apps/web BrandingProvider"] -->|GET /api/company/config| Routes["modules/companies/branding-routes.ts"]
    WebImg["Header img tag"] -->|GET /api/company/branding/logo?company=slug| Routes
    AdminWeb["apps/web /administracao/empresa"] -->|PUT config + presigned logo upload| Routes
    Routes --> Storage["Reuse: app.storage (local / S3)"]
    Routes --> DB["PostgreSQL company_config (RLS company_isolation)"]
```

---

## Code Reuse Analysis

### Existing Components to Leverage

| Component | Location | How to Use |
| --- | --- | --- |
| `app.storage` (`presignUpload`, `presignDownload`, `head`, `readRange`, `delete`) | `apps/api/src/storage/types.ts` | Reuse identical presigned upload/download flow used by attachments |
| Magic-byte content detection | `apps/api/src/modules/attachments/` | Reuse image magic-byte check (`image/png`, `image/jpeg`, `image/webp`) |
| `config: { access: 'public', company: 'query' }` | `apps/api/src/plugins/company.ts` | Allow `<img>` tag to load logo via `?company=<slug>` |
| RLS migration template | `apps/api/drizzle/0006_notification_rls.sql` | Enable `company_isolation` on `company_config` |

### Integration Points

| System | Integration Method |
| --- | --- |
| `packages/contracts/src/company.ts` | Add `HexColor`, `CompanyConfigResponse`, `UpdateCompanyConfigRequest`, `LogoUploadUrlRequest`, `LogoUploadUrlResponse`, `ConfirmLogoUploadRequest` |
| `apps/api/src/db/schema.ts` + migrations | Add `companyConfig` table + custom RLS migration |
| `apps/api/src/app.ts` | Register `brandingRoutes` |
| `apps/web/src/routes/` | Wire `BrandingProvider` in root layout and add `/administracao/empresa` |

---

## Data Models

### `company_config` table

```typescript
{
  id: uuid('id').primaryKey(),
  version: bigint('version', { mode: 'number' }).notNull(),
  companyId: uuid('company_id').notNull(),
  primaryColor: char('primary_color', { length: 7 }),
  secondaryColor: char('secondary_color', { length: 7 }),
  termsOfUse: text('terms_of_use'),
  supportEmail: varchar('support_email', { length: 254 }),
  supportPhone: varchar('support_phone', { length: 30 }),
  logoStorageKey: varchar('logo_storage_key', { length: 255 }),
  updatedAt: timestamptz('updated_at').notNull(),
}
```

**Constraints**:
- `UNIQUE (company_id)`
- `companyOwner('company_config_company_fk', t.companyId)`
- CHECKs: `primary_color IS NULL OR primary_color ~ '^#[0-9a-fA-F]{6}$'`, `secondary_color IS NULL OR secondary_color ~ '^#[0-9a-fA-F]{6}$'`

---

## Error Handling Strategy

| Error Scenario | Handling | User Impact |
| --- | --- | --- |
| Invalid hex color | `400 Bad Request` | Inline validation message |
| Logo > 2 MB or wrong magic bytes | Delete object from storage, return `413` / `415` | Clear upload rejection message |
| Confirming a storage key from another company prefix | `400 Bad Request` | Prevents cross-tenant key hijack |
| No logo configured on `GET /api/company/branding/logo` | `404 Not Found` | UI only renders `<img>` when `hasLogo === true` |

---

## Risks & Concerns

| Concern | Location (file:line) | Impact | Mitigation |
| --- | --- | --- | --- |
| `plugins/company.ts` documents that only `/api/attachments/:id/content` uses `company: 'query'` | `apps/api/src/plugins/company.ts` | Reviewers expect query-company routes to be explicitly justified and read-only | Document `GET /api/company/branding/logo` in `AGENTS.md`/comments as a read-only public asset redirect |
| Orphaned logo objects if admin uploads but never confirms | `app.storage` | Minor storage growth | Keep logo limit at 2 MB and rate-limit upload-url issuance |

---

## Tech Decisions (only non-obvious ones)

| Decision | Choice | Rationale |
| --- | --- | --- |
| Presigned upload via `app.storage` vs. storing base64 in PostgreSQL | Presigned upload via `app.storage` | Keeps PostgreSQL lean and reuses the tested local/S3 storage contract |
