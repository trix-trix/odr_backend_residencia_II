-- The chamado, and the andamento that explains what happened to it.
--
-- One aggregate covers reclamação, denúncia and caso: the flows never open one
-- from another, they are the same object named differently at different points.
--
-- An atendimento is not a row here. The staff member working a chamado is its
-- assignee, so "Meus atendimentos" is a query over assignment, and each
-- routing, reply and status change is appended to ticket_event.

CREATE TABLE ticket (
    id              UUID                     PRIMARY KEY,
    version         BIGINT                   NOT NULL,
    type            VARCHAR(16)              NOT NULL,
    -- Required at intake: it is what grades and routes the chamado.
    category_id     UUID                     NOT NULL,
    problem         VARCHAR(255)             NOT NULL,
    details         TEXT,
    status          VARCHAR(24)              NOT NULL,
    priority        VARCHAR(16),
    -- Never null: an anonymous consumer still holds a row, so every chamado
    -- has an owner even when it carries no identifying detail.
    consumer_id     UUID                     NOT NULL,
    -- The código de acompanhamento. Stored in the clear because it is meant to
    -- be transcribed; it identifies a chamado and does not authorise reading
    -- one. The endpoint that serves anonymous lookup must pair it with
    -- something else, which is an open decision.
    tracking_code   VARCHAR(32)              NOT NULL,
    sector_id       UUID,
    assignee_id     UUID,
    resolution_path VARCHAR(16),
    resolution      TEXT,
    created_at      TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at      TIMESTAMP WITH TIME ZONE NOT NULL,
    resolved_at     TIMESTAMP WITH TIME ZONE,
    closed_at       TIMESTAMP WITH TIME ZONE,
    CONSTRAINT ticket_tracking_code_unique UNIQUE (tracking_code),
    CONSTRAINT ticket_category_fk FOREIGN KEY (category_id) REFERENCES category (id),
    CONSTRAINT ticket_consumer_fk FOREIGN KEY (consumer_id) REFERENCES consumer (id),
    CONSTRAINT ticket_sector_fk FOREIGN KEY (sector_id) REFERENCES sector (id),
    CONSTRAINT ticket_assignee_fk FOREIGN KEY (assignee_id) REFERENCES employee (id),
    CONSTRAINT ticket_type_valid CHECK (type IN ('RECLAMACAO', 'DENUNCIA')),
    CONSTRAINT ticket_status_valid CHECK (status IN (
        'SUBMITTED', 'ROUTED', 'IN_SERVICE', 'IN_NEGOTIATION',
        'IN_MEDIATION', 'RESOLVED', 'CLOSED')),
    CONSTRAINT ticket_priority_valid
        CHECK (priority IS NULL OR priority IN ('LOW', 'MEDIUM', 'HIGH')),
    CONSTRAINT ticket_resolution_path_valid
        CHECK (resolution_path IS NULL OR resolution_path IN
            ('NEGOTIATION', 'MEDIATION', 'OTHER')),
    -- A closed chamado must say when it closed, and a resolved one when it
    -- resolved. Which transitions are legal is a service rule; that a
    -- terminal state carries its timestamp is not.
    CONSTRAINT ticket_closed_has_timestamp
        CHECK ((status = 'CLOSED') = (closed_at IS NOT NULL)),
    CONSTRAINT ticket_resolved_before_closed
        CHECK (resolved_at IS NULL OR closed_at IS NULL OR resolved_at <= closed_at)
);

CREATE INDEX ticket_consumer_id_index ON ticket (consumer_id);
CREATE INDEX ticket_assignee_id_index ON ticket (assignee_id);
CREATE INDEX ticket_sector_id_status_index ON ticket (sector_id, status);
CREATE INDEX ticket_category_id_index ON ticket (category_id);

-- Append-only: nothing updates a row here, and an andamento that could be
-- edited would not be evidence of anything. The version column is not an
-- invitation to edit it; identifiers are assigned by the application, so it is
-- what lets Spring Data JDBC tell an insert from an update at all.
CREATE TABLE ticket_event (
    id          UUID                     PRIMARY KEY,
    version     BIGINT                   NOT NULL,
    ticket_id   UUID                     NOT NULL,
    kind        VARCHAR(32)              NOT NULL,
    actor_kind  VARCHAR(16)              NOT NULL,
    -- Null exactly when the installation acted on nobody's behalf. Consumers
    -- and employees are separate tables, so no single foreign key fits and
    -- the kind is what disambiguates the id.
    actor_id    UUID,
    note        VARCHAR(500),
    occurred_at TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT ticket_event_ticket_fk FOREIGN KEY (ticket_id) REFERENCES ticket (id),
    CONSTRAINT ticket_event_actor_kind_valid
        CHECK (actor_kind IN ('CONSUMER', 'EMPLOYEE', 'SYSTEM')),
    CONSTRAINT ticket_event_actor_id_matches_kind
        CHECK ((actor_kind = 'SYSTEM') = (actor_id IS NULL)),
    CONSTRAINT ticket_event_kind_valid CHECK (kind IN (
        'SUBMITTED', 'ROUTED', 'ASSIGNED', 'PRIORITISED', 'REPLIED',
        'STATUS_CHANGED', 'RESOLUTION_PATH_CHOSEN', 'MEDIATION_ACCEPTED',
        'MEDIATION_REFUSED', 'AGREEMENT_RECORDED', 'NO_AGREEMENT_RECORDED',
        'RESULT_FORMALISED', 'RESOLVED', 'CLOSED'))
);

CREATE INDEX ticket_event_ticket_id_occurred_at_index
    ON ticket_event (ticket_id, occurred_at);
