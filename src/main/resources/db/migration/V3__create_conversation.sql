-- Conversations are not linked to a Call yet: the Call fields and the
-- caso/atendimento/Session relationship are still open (TRELLO_QUESTIONS Q01).
-- A later migration adds call_id and its foreign key once that is decided.
CREATE TABLE conversation (
    id         UUID                     PRIMARY KEY,
    version    BIGINT                   NOT NULL,
    client_id  UUID                     NOT NULL REFERENCES app_user (id),
    subject    VARCHAR(160)             NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX conversation_client_idx ON conversation (client_id, updated_at DESC);

CREATE TABLE conversation_message (
    id              UUID                     PRIMARY KEY,
    version         BIGINT                   NOT NULL,
    conversation_id UUID                     NOT NULL REFERENCES conversation (id) ON DELETE CASCADE,
    author_id       UUID                     NOT NULL REFERENCES app_user (id),
    content         TEXT                     NOT NULL,
    created_at      TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX conversation_message_conversation_idx
    ON conversation_message (conversation_id, created_at);
