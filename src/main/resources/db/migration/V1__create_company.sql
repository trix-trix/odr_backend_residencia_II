CREATE TABLE company (
    id         UUID         PRIMARY KEY,
    name       VARCHAR(120) NOT NULL,
    status     VARCHAR(16)  NOT NULL,
    created_at TIMESTAMPTZ  NOT NULL,
    updated_at TIMESTAMPTZ  NOT NULL
);
