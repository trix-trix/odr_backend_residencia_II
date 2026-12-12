-- Backfill bit 21 (CLIMATE_SURVEY_MANAGE = 1 << 21 = 2097152) on existing seeded ADMIN roles, which
-- hold every permission; roles created from now on get it from SEEDED_ROLES.
UPDATE "role"
SET "permission_mask" = "permission_mask" | 2097152
WHERE "code" = 'ADMIN';
