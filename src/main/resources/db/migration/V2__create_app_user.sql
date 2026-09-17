CREATE TABLE app_user (
    id            UUID                     PRIMARY KEY,
    version       BIGINT                   NOT NULL,
    name          VARCHAR(120)             NOT NULL,
    email         VARCHAR(254)             NOT NULL,
    password_hash VARCHAR(512)             NOT NULL,
    role          VARCHAR(24)              NOT NULL,
    enabled       BOOLEAN                  NOT NULL DEFAULT TRUE,
    created_at    TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at    TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT app_user_email_unique UNIQUE (email),
    CONSTRAINT app_user_email_normalized CHECK (email = LOWER(TRIM(email))),
    CONSTRAINT app_user_role_valid CHECK (role IN ('CONSUMER', 'EMPLOYEE', 'MEDIATOR', 'ADMIN'))
);
