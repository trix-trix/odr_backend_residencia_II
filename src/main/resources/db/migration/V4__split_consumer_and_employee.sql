-- Consumers and employees become separate aggregates, because they
-- authenticate in entirely different ways.
--
-- A consumer may be anonymous: every identity column is nullable, and such a
-- consumer holds only an access key. The key is stored split, because a per-row
-- salted hash cannot be looked up without scanning the table. `key_selector` is
-- the indexed clear half; `key_verifier_hash` is SHA-256 of the secret half.
-- No slow KDF is used there: the verifier is 256 random bits, so there is no
-- offline guessing attack for one to defend against.
--
-- An employee holds no password at all. Gov.br proves identity but grants no
-- access, so the row must exist beforehand and is matched on the verified CPF.

-- Employees carry no CPF in the old table, so they cannot be moved
-- automatically. Nothing is dropped silently.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM app_user u JOIN role r ON r.id = u.role_id
               WHERE r.code IS DISTINCT FROM 'CONSUMER') THEN
        RAISE EXCEPTION 'Staff accounts cannot be migrated automatically: employees now '
                        'authenticate through Gov.br and are matched on CPF, which app_user '
                        'never stored. Re-provision staff after this migration.';
    END IF;
END $$;

CREATE TABLE consumer (
    id                UUID                     PRIMARY KEY,
    version           BIGINT                   NOT NULL,
    name              VARCHAR(120),
    cpf               VARCHAR(11),
    email             VARCHAR(254),
    phone             VARCHAR(20),
    password_hash     VARCHAR(512),
    key_selector      VARCHAR(32),
    key_verifier_hash VARCHAR(64),
    enabled           BOOLEAN                  NOT NULL DEFAULT TRUE,
    created_at        TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at        TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT consumer_email_unique UNIQUE (email),
    CONSTRAINT consumer_cpf_unique UNIQUE (cpf),
    CONSTRAINT consumer_key_selector_unique UNIQUE (key_selector),
    CONSTRAINT consumer_email_normalized CHECK (email IS NULL OR email = LOWER(TRIM(email))),
    -- Each credential is all-or-nothing, so no half-configured login can exist.
    CONSTRAINT consumer_password_credential_complete
        CHECK ((email IS NULL AND password_hash IS NULL)
            OR (email IS NOT NULL AND password_hash IS NOT NULL)),
    CONSTRAINT consumer_key_credential_complete
        CHECK ((key_selector IS NULL AND key_verifier_hash IS NULL)
            OR (key_selector IS NOT NULL AND key_verifier_hash IS NOT NULL)),
    -- An account nobody can ever sign in to is a bug, not a state.
    CONSTRAINT consumer_has_a_credential
        CHECK (password_hash IS NOT NULL OR key_verifier_hash IS NOT NULL)
);

CREATE TABLE employee (
    id         UUID                     PRIMARY KEY,
    version    BIGINT                   NOT NULL,
    name       VARCHAR(120)             NOT NULL,
    cpf        VARCHAR(11)              NOT NULL,
    email      VARCHAR(254),
    gov_sub    VARCHAR(255),
    role_id    UUID                     NOT NULL,
    sector_id  UUID,
    enabled    BOOLEAN                  NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT employee_cpf_unique UNIQUE (cpf),
    CONSTRAINT employee_gov_sub_unique UNIQUE (gov_sub),
    CONSTRAINT employee_cpf_digits CHECK (cpf ~ '^[0-9]{11}$'),
    CONSTRAINT employee_email_normalized CHECK (email IS NULL OR email = LOWER(TRIM(email))),
    CONSTRAINT employee_role_fk FOREIGN KEY (role_id) REFERENCES role (id)
);

CREATE INDEX employee_role_id_index ON employee (role_id);
CREATE INDEX employee_sector_id_index ON employee (sector_id);

INSERT INTO consumer (id, version, name, email, password_hash, enabled, created_at, updated_at)
SELECT id, version, name, email, password_hash, enabled, created_at, updated_at FROM app_user;

DROP TABLE app_user;

-- Consumers no longer reference the role table, so no administrator edit can
-- grant them a staff capability. Their permissions are fixed in Consumer.
DELETE FROM role WHERE code = 'CONSUMER';
ALTER TABLE role DROP CONSTRAINT role_code_valid;
ALTER TABLE role
    ADD CONSTRAINT role_code_valid
    CHECK (code IS NULL OR code IN ('MEDIATOR', 'MANAGER', 'ADMIN'));
