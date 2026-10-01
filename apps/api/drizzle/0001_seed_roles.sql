-- The three seeded staff roles. Code finds them by their immutable `code`;
-- `name` is administrator-editable, so it is never a lookup key. Consumers hold
-- no role: their capabilities are fixed in code.
--
-- Masks are by bit position in src/core/domain/permission.ts, and a test
-- compares these rows with SEEDED_ROLES so the two cannot drift:
--   0 TICKET_SUBMIT          1 TICKET_VIEW_OWN     2 TICKET_REPLY     3 SURVEY_RESPOND
--   4 TICKET_VIEW_ASSIGNED   5 TICKET_VIEW_ALL     6 TICKET_RESPOND   7 TICKET_ASSIGN
--   8 TICKET_PRIORITIZE      9 TICKET_CLOSE       10 MEDIATION_CONDUCT
--  11 MEDIATION_FORMALIZE   12 STAFF_VIEW         13 STAFF_MANAGE    14 STAFF_PERMISSIONS
--  15 SECTOR_MANAGE         16 CATEGORY_MANAGE    17 INSTALLATION_CONFIGURE
--  18 REPORT_VIEW           19 REPORT_EXPORT
INSERT INTO role (id, version, code, name, description, permission_mask, scope, system_role,
                  created_at, updated_at)
VALUES
    (gen_random_uuid(), 0, 'MEDIATOR', 'Mediador',
     'Atende e media os chamados do seu setor.',
     (1::BIGINT << 4) | (1::BIGINT << 6) | (1::BIGINT << 8) | (1::BIGINT << 9)
       | (1::BIGINT << 10) | (1::BIGINT << 11),
     'SECTOR', TRUE, NOW(), NOW()),

    (gen_random_uuid(), 0, 'MANAGER', 'Gerente',
     'Supervisiona um setor e administra o acesso da equipe nele.',
     (1::BIGINT << 4) | (1::BIGINT << 5) | (1::BIGINT << 6) | (1::BIGINT << 7)
       | (1::BIGINT << 8) | (1::BIGINT << 9) | (1::BIGINT << 10) | (1::BIGINT << 11)
       | (1::BIGINT << 12) | (1::BIGINT << 13) | (1::BIGINT << 14)
       | (1::BIGINT << 18) | (1::BIGINT << 19),
     'SECTOR', TRUE, NOW(), NOW()),

    (gen_random_uuid(), 0, 'ADMIN', 'Administrador',
     'Administra a instalação, incluindo configuração e identidade visual.',
     (1::BIGINT << 20) - 1,
     'INSTALLATION', TRUE, NOW(), NOW());
