-- Sectors and categories: the two tables a chamado needs before it can exist.
--
-- employee.sector_id was added in V3 without a foreign key, because the table
-- it points at did not exist yet. That reference is completed here.
--
-- A category is what lets an arriving chamado be graded and routed without a
-- human reading it first: it names the sector that normally handles this kind
-- of problem and how urgently it is normally treated. Both are suggestions a
-- service may apply, not constraints — nothing in the schema forces a ticket
-- into its category's sector.

CREATE TABLE sector (
    id          UUID                     PRIMARY KEY,
    version     BIGINT                   NOT NULL,
    name        VARCHAR(120)             NOT NULL,
    description VARCHAR(255),
    -- Sectors are disabled, never deleted: tickets and employees reference them.
    enabled     BOOLEAN                  NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at  TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT sector_name_unique UNIQUE (name)
);

ALTER TABLE employee
    ADD CONSTRAINT employee_sector_fk FOREIGN KEY (sector_id) REFERENCES sector (id);

CREATE TABLE category (
    id                 UUID                     PRIMARY KEY,
    version            BIGINT                   NOT NULL,
    name               VARCHAR(120)             NOT NULL,
    description        VARCHAR(255),
    -- Where this kind of problem normally goes, and how urgent it normally is.
    default_sector_id  UUID,
    default_priority   VARCHAR(16),
    enabled            BOOLEAN                  NOT NULL DEFAULT TRUE,
    created_at         TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at         TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT category_name_unique UNIQUE (name),
    CONSTRAINT category_default_sector_fk
        FOREIGN KEY (default_sector_id) REFERENCES sector (id),
    CONSTRAINT category_default_priority_valid
        CHECK (default_priority IS NULL OR default_priority IN ('LOW', 'MEDIUM', 'HIGH'))
);

CREATE INDEX category_default_sector_id_index ON category (default_sector_id);
