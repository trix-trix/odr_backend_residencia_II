-- Conversations, their messages, and the files filed with either a chamado or
-- a message.
--
-- The scaffolding called a conversation a "session", which collided with the
-- Redis-backed security session it has nothing to do with. The diagram calls it
-- a conversa, and so does this table.
--
-- A chamado holds at most one thread of each type, so what was said during
-- mediation stays a set of rows rather than a date range, and access rules can
-- later be hung on the type instead of on timestamps.

CREATE TABLE conversation (
    id         UUID                     PRIMARY KEY,
    version    BIGINT                   NOT NULL,
    ticket_id  UUID                     NOT NULL,
    type       VARCHAR(16)              NOT NULL,
    opened_at  TIMESTAMP WITH TIME ZONE NOT NULL,
    closed_at  TIMESTAMP WITH TIME ZONE,
    CONSTRAINT conversation_ticket_fk FOREIGN KEY (ticket_id) REFERENCES ticket (id),
    CONSTRAINT conversation_type_valid CHECK (type IN ('ATTENDANCE', 'MEDIATION')),
    CONSTRAINT conversation_ticket_type_unique UNIQUE (ticket_id, type),
    CONSTRAINT conversation_closed_after_opened
        CHECK (closed_at IS NULL OR closed_at >= opened_at)
);

-- Its own table rather than a nested collection: a thread grows without bound,
-- and Spring Data JDBC loads an aggregate whole.
CREATE TABLE message (
    id              UUID                     PRIMARY KEY,
    version         BIGINT                   NOT NULL,
    conversation_id UUID                     NOT NULL,
    author_kind     VARCHAR(16)              NOT NULL,
    author_id       UUID,
    content         TEXT                     NOT NULL,
    sent_at         TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT message_conversation_fk
        FOREIGN KEY (conversation_id) REFERENCES conversation (id),
    CONSTRAINT message_author_kind_valid
        CHECK (author_kind IN ('CONSUMER', 'EMPLOYEE', 'SYSTEM')),
    CONSTRAINT message_author_id_matches_kind
        CHECK ((author_kind = 'SYSTEM') = (author_id IS NULL))
);

CREATE INDEX message_conversation_id_sent_at_index ON message (conversation_id, sent_at);

-- Metadata only. The bytes live outside the database under storage_key, behind
-- an adapter that arrives with the upload endpoint. Media in a BYTEA column
-- would bloat every backup and be read from disk on any query touching its
-- owner.
CREATE TABLE attachment (
    id               UUID                     PRIMARY KEY,
    version          BIGINT                   NOT NULL,
    -- "Anexar mídia" files against the chamado; a reply files against its
    -- message. Exactly one, enforced here rather than trusted to callers.
    ticket_id        UUID,
    message_id       UUID,
    storage_key      VARCHAR(255)             NOT NULL,
    -- As supplied by the uploader: never a path, and never trusted.
    filename         VARCHAR(255)             NOT NULL,
    content_type     VARCHAR(255)             NOT NULL,
    size_bytes       BIGINT                   NOT NULL,
    -- Integrity, not deduplication: two consumers filing the same photo on
    -- unrelated chamados must not share a row, because access follows the owner.
    sha256           CHAR(64)                 NOT NULL,
    uploaded_by_kind VARCHAR(16)              NOT NULL,
    uploaded_by_id   UUID,
    uploaded_at      TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT attachment_storage_key_unique UNIQUE (storage_key),
    CONSTRAINT attachment_ticket_fk FOREIGN KEY (ticket_id) REFERENCES ticket (id),
    CONSTRAINT attachment_message_fk FOREIGN KEY (message_id) REFERENCES message (id),
    CONSTRAINT attachment_has_exactly_one_owner
        CHECK ((ticket_id IS NULL) <> (message_id IS NULL)),
    CONSTRAINT attachment_size_positive CHECK (size_bytes > 0),
    CONSTRAINT attachment_sha256_hex CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    CONSTRAINT attachment_uploaded_by_kind_valid
        CHECK (uploaded_by_kind IN ('CONSUMER', 'EMPLOYEE', 'SYSTEM')),
    CONSTRAINT attachment_uploaded_by_id_matches_kind
        CHECK ((uploaded_by_kind = 'SYSTEM') = (uploaded_by_id IS NULL))
);

CREATE INDEX attachment_ticket_id_index ON attachment (ticket_id);
CREATE INDEX attachment_message_id_index ON attachment (message_id);
