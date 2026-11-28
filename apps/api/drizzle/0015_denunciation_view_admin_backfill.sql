-- Backfill bit 20 (DENUNCIATION_VIEW = 1 << 20 = 1048576) on existing seeded ADMIN roles.
UPDATE "role"
SET "permission_mask" = "permission_mask" | 1048576
WHERE "code" = 'ADMIN';
