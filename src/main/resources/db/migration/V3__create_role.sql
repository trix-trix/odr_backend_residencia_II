-- Roles become rows so an installation can define the cargos its own structure
-- needs. Capabilities are a Permission bitmask; bit positions are declared in
-- com.odrcom.residencia.core.domain.Permission and must never be renumbered.
--
-- Four roles are seeded because code resolves them by code: registration needs
-- CONSUMER and provisioning needs ADMIN. `code` is immutable while `name` is
-- administrator-editable, so renaming a role cannot break a lookup. Roles an
-- installation creates have code NULL.

CREATE TABLE role (
    id              UUID                     PRIMARY KEY,
    version         BIGINT                   NOT NULL,
    code            VARCHAR(32),
    name            VARCHAR(80)              NOT NULL,
    description     VARCHAR(255),
    permission_mask BIGINT                   NOT NULL DEFAULT 0,
    scope           VARCHAR(16)              NOT NULL,
    system_role     BOOLEAN                  NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at      TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT role_code_unique UNIQUE (code),
    CONSTRAINT role_name_unique UNIQUE (name),
    CONSTRAINT role_code_valid CHECK (code IS NULL OR code IN ('CONSUMER', 'MEDIATOR', 'MANAGER', 'ADMIN')),
    CONSTRAINT role_scope_valid CHECK (scope IN ('SELF', 'SECTOR', 'FILIAL', 'INSTALLATION')),
    CONSTRAINT role_permission_mask_non_negative CHECK (permission_mask >= 0),
    -- A seeded role must keep its code, so it can never be orphaned by an edit.
    CONSTRAINT role_system_has_code CHECK (system_role = FALSE OR code IS NOT NULL)
);

-- Seeded permission masks, by bit position in Permission:
--   0 CALL_SUBMIT            1 CALL_VIEW_OWN       2 CALL_REPLY       3 SURVEY_RESPOND
--   4 CALL_VIEW_ASSIGNED     5 CALL_VIEW_ALL       6 CALL_RESPOND     7 CALL_ASSIGN
--   8 CALL_PRIORITIZE        9 CALL_CLOSE         10 MEDIATION_CONDUCT
--  11 MEDIATION_FORMALIZE   12 STAFF_VIEW         13 STAFF_MANAGE    14 STAFF_PERMISSIONS
--  15 SECTOR_MANAGE         16 CATEGORY_MANAGE    17 INSTALLATION_CONFIGURE
--  18 REPORT_VIEW           19 REPORT_EXPORT
INSERT INTO role (id, version, code, name, description, permission_mask, scope, system_role,
                  created_at, updated_at)
VALUES
    (gen_random_uuid(), 0, 'CONSUMER', 'Consumidor',
     'Registra e acompanha os próprios chamados.',
     (1::BIGINT << 0) | (1::BIGINT << 1) | (1::BIGINT << 2) | (1::BIGINT << 3),
     'SELF', TRUE, NOW(), NOW()),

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

-- Move accounts onto the role table. EMPLOYEE and MEDIATOR merge: on this
-- platform the staff member who works a case is the mediator.
ALTER TABLE app_user ADD COLUMN role_id UUID;

UPDATE app_user SET role_id = (SELECT id FROM role WHERE code = 'CONSUMER')
    WHERE role = 'CONSUMER';
UPDATE app_user SET role_id = (SELECT id FROM role WHERE code = 'MEDIATOR')
    WHERE role IN ('EMPLOYEE', 'MEDIATOR');
UPDATE app_user SET role_id = (SELECT id FROM role WHERE code = 'ADMIN')
    WHERE role = 'ADMIN';

ALTER TABLE app_user DROP CONSTRAINT app_user_role_valid;
ALTER TABLE app_user DROP COLUMN role;
ALTER TABLE app_user ALTER COLUMN role_id SET NOT NULL;
ALTER TABLE app_user
    ADD CONSTRAINT app_user_role_fk FOREIGN KEY (role_id) REFERENCES role (id);

-- The sector the account works in. No foreign key yet: the sector table does
-- not exist, so the reference is added with that migration.
ALTER TABLE app_user ADD COLUMN sector_id UUID;

CREATE INDEX app_user_role_id_index ON app_user (role_id);
