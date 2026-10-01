/**
 * The database, as the single source migrations are generated from.
 *
 * Rules that must hold whoever writes a row live here as CHECK constraints,
 * not in services: a service can be bypassed by a script, a migration or a
 * future endpoint, and the constraint cannot. Constraint and index names are
 * part of the contract, because tests and error mapping look them up.
 *
 * Identifiers are assigned by the application, and every table carries a
 * `version` that an update must increment and match, so two writers editing
 * the same row cannot silently overwrite each other.
 *
 * Tables reference each other by id rather than nesting: messages, events and
 * attachments grow without bound, and reading a chamado must not load them.
 */
import {
  AccessScope,
  ActorKind,
  ConversationType,
  ResolutionPath,
  RoleCode,
  TicketEventKind,
  TicketPriority,
  TicketStatus,
  TicketType,
} from '@residencia/contracts';
import { type SQL, sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  boolean,
  char,
  check,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

/** A contracts enum's values, as the non-empty tuple Drizzle's `enum` option wants. */
function values<T extends string>(schema: { readonly options: readonly T[] }): [T, ...T[]] {
  return schema.options as [T, ...T[]];
}

const timestamptz = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

/** `column IN (...)`, listing the values a contracts enum declares. */
function oneOf(column: AnyPgColumn, values: readonly string[]): SQL {
  const list = sql.join(
    values.map((value) => sql.raw(`'${value}'`)),
    sql.raw(', '),
  );
  return sql`${column} IN (${list})`;
}

function nullOrOneOf(column: AnyPgColumn, values: readonly string[]): SQL {
  return sql`${column} IS NULL OR ${oneOf(column, values)}`;
}

/** Lowercase and trimmed, so uniqueness cannot be dodged by case or spacing. */
function normalizedEmail(column: AnyPgColumn): SQL {
  return sql`${column} IS NULL OR ${column} = LOWER(TRIM(${column}))`;
}

/** An actor id is null exactly when the installation acted on nobody's behalf. */
function actorIdMatchesKind(kind: AnyPgColumn, id: AnyPgColumn): SQL {
  return sql`(${kind} = 'SYSTEM') = (${id} IS NULL)`;
}

/**
 * Staff cargos. Rows rather than an enum, so an installation can define the
 * cargos its own structure needs. Three are seeded with an immutable `code`,
 * which is what code looks them up by; `name` is administrator-editable.
 * Capabilities are a bitmask whose positions are a database contract; see
 * `core/domain/permission.ts`.
 */
export const role = pgTable(
  'role',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    code: varchar('code', { length: 32, enum: values(RoleCode) }),
    name: varchar('name', { length: 80 }).notNull(),
    description: varchar('description', { length: 255 }),
    // drizzle-kit cannot serialise a bigint literal default, so it is written as SQL.
    permissionMask: bigint('permission_mask', { mode: 'bigint' })
      .notNull()
      .default(sql`0`),
    scope: varchar('scope', { length: 16, enum: values(AccessScope) }).notNull(),
    systemRole: boolean('system_role').notNull().default(false),
    createdAt: timestamptz('created_at').notNull(),
    updatedAt: timestamptz('updated_at').notNull(),
  },
  (t) => [
    unique('role_code_unique').on(t.code),
    unique('role_name_unique').on(t.name),
    check('role_code_valid', nullOrOneOf(t.code, RoleCode.options)),
    check('role_scope_valid', oneOf(t.scope, AccessScope.options)),
    check('role_permission_mask_non_negative', sql`${t.permissionMask} >= 0`),
    // A seeded role must keep its code, so it can never be orphaned by an edit.
    check('role_system_has_code', sql`${t.systemRole} = FALSE OR ${t.code} IS NOT NULL`),
  ],
);

/**
 * Someone who files and follows chamados. Every identity column is nullable,
 * because a consumer may be anonymous and hold only an access key.
 *
 * The key is split so the stored credential is both hashed and findable:
 * `key_selector` is the indexed clear half, and `key_verifier_hash` is SHA-256
 * of the secret half. No slow KDF is used there, because the verifier is 256
 * random bits and there is no offline guessing attack for one to defend against.
 */
export const consumer = pgTable(
  'consumer',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    name: varchar('name', { length: 120 }),
    cpf: varchar('cpf', { length: 11 }),
    email: varchar('email', { length: 254 }),
    phone: varchar('phone', { length: 20 }),
    passwordHash: varchar('password_hash', { length: 512 }),
    keySelector: varchar('key_selector', { length: 32 }),
    keyVerifierHash: varchar('key_verifier_hash', { length: 64 }),
    enabled: boolean('enabled').notNull().default(true),
    createdAt: timestamptz('created_at').notNull(),
    updatedAt: timestamptz('updated_at').notNull(),
  },
  (t) => [
    unique('consumer_email_unique').on(t.email),
    unique('consumer_cpf_unique').on(t.cpf),
    unique('consumer_key_selector_unique').on(t.keySelector),
    check('consumer_email_normalized', normalizedEmail(t.email)),
    // Each credential is all-or-nothing, so no half-configured login can exist.
    check(
      'consumer_password_credential_complete',
      sql`(${t.email} IS NULL AND ${t.passwordHash} IS NULL) OR (${t.email} IS NOT NULL AND ${t.passwordHash} IS NOT NULL)`,
    ),
    check(
      'consumer_key_credential_complete',
      sql`(${t.keySelector} IS NULL AND ${t.keyVerifierHash} IS NULL) OR (${t.keySelector} IS NOT NULL AND ${t.keyVerifierHash} IS NOT NULL)`,
    ),
    // An account nobody can ever sign in to is a bug, not a state.
    check(
      'consumer_has_a_credential',
      sql`${t.passwordHash} IS NOT NULL OR ${t.keyVerifierHash} IS NOT NULL`,
    ),
  ],
);

/**
 * An internal division tickets are routed to; the unit SECTOR scope bounds.
 * Disabled, never deleted: tickets and employees reference it.
 */
export const sector = pgTable(
  'sector',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    description: varchar('description', { length: 255 }),
    enabled: boolean('enabled').notNull().default(true),
    createdAt: timestamptz('created_at').notNull(),
    updatedAt: timestamptz('updated_at').notNull(),
  },
  (t) => [unique('sector_name_unique').on(t.name)],
);

/**
 * A staff member. Employees hold no password: they sign in through Gov.br,
 * which proves identity but grants nothing, so the row must exist beforehand
 * and is matched on the verified CPF. `gov_sub` is bound on first login.
 */
export const employee = pgTable(
  'employee',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    cpf: varchar('cpf', { length: 11 }).notNull(),
    email: varchar('email', { length: 254 }),
    govSub: varchar('gov_sub', { length: 255 }),
    roleId: uuid('role_id').notNull(),
    sectorId: uuid('sector_id'),
    enabled: boolean('enabled').notNull().default(true),
    createdAt: timestamptz('created_at').notNull(),
    updatedAt: timestamptz('updated_at').notNull(),
  },
  (t) => [
    unique('employee_cpf_unique').on(t.cpf),
    unique('employee_gov_sub_unique').on(t.govSub),
    check('employee_cpf_digits', sql`${t.cpf} ~ '^[0-9]{11}$'`),
    check('employee_email_normalized', normalizedEmail(t.email)),
    foreignKey({ name: 'employee_role_fk', columns: [t.roleId], foreignColumns: [role.id] }),
    foreignKey({ name: 'employee_sector_fk', columns: [t.sectorId], foreignColumns: [sector.id] }),
    index('employee_role_id_index').on(t.roleId),
    index('employee_sector_id_index').on(t.sectorId),
  ],
);

/**
 * A kind of problem a chamado is filed under. Its default sector and priority
 * are suggestions staff apply, not rules that fire by themselves.
 */
export const category = pgTable(
  'category',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    description: varchar('description', { length: 255 }),
    defaultSectorId: uuid('default_sector_id'),
    defaultPriority: varchar('default_priority', { length: 16, enum: values(TicketPriority) }),
    enabled: boolean('enabled').notNull().default(true),
    createdAt: timestamptz('created_at').notNull(),
    updatedAt: timestamptz('updated_at').notNull(),
  },
  (t) => [
    unique('category_name_unique').on(t.name),
    foreignKey({
      name: 'category_default_sector_fk',
      columns: [t.defaultSectorId],
      foreignColumns: [sector.id],
    }),
    check(
      'category_default_priority_valid',
      nullOrOneOf(t.defaultPriority, TicketPriority.options),
    ),
    index('category_default_sector_id_index').on(t.defaultSectorId),
  ],
);

/**
 * The chamado. Reclamação, denúncia and caso are one aggregate, because the
 * flows never open one from another. An atendimento is not a row: whoever
 * works it is `assignee_id`, and what happened to it is `ticket_event`.
 */
export const ticket = pgTable(
  'ticket',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    type: varchar('type', { length: 16, enum: values(TicketType) }).notNull(),
    // Required at intake: it is what grades and routes the chamado.
    categoryId: uuid('category_id').notNull(),
    problem: varchar('problem', { length: 255 }).notNull(),
    details: text('details'),
    status: varchar('status', { length: 24, enum: values(TicketStatus) }).notNull(),
    priority: varchar('priority', { length: 16, enum: values(TicketPriority) }),
    // Never null: an anonymous consumer still holds a row.
    consumerId: uuid('consumer_id').notNull(),
    // The código de acompanhamento: an identifier, not a credential. Holding
    // one must not by itself authorise reading the chamado.
    trackingCode: varchar('tracking_code', { length: 32 }).notNull(),
    sectorId: uuid('sector_id'),
    assigneeId: uuid('assignee_id'),
    resolutionPath: varchar('resolution_path', { length: 16, enum: values(ResolutionPath) }),
    resolution: text('resolution'),
    createdAt: timestamptz('created_at').notNull(),
    updatedAt: timestamptz('updated_at').notNull(),
    resolvedAt: timestamptz('resolved_at'),
    closedAt: timestamptz('closed_at'),
  },
  (t) => [
    unique('ticket_tracking_code_unique').on(t.trackingCode),
    foreignKey({
      name: 'ticket_category_fk',
      columns: [t.categoryId],
      foreignColumns: [category.id],
    }),
    foreignKey({
      name: 'ticket_consumer_fk',
      columns: [t.consumerId],
      foreignColumns: [consumer.id],
    }),
    foreignKey({ name: 'ticket_sector_fk', columns: [t.sectorId], foreignColumns: [sector.id] }),
    foreignKey({
      name: 'ticket_assignee_fk',
      columns: [t.assigneeId],
      foreignColumns: [employee.id],
    }),
    check('ticket_type_valid', oneOf(t.type, TicketType.options)),
    check('ticket_status_valid', oneOf(t.status, TicketStatus.options)),
    check('ticket_priority_valid', nullOrOneOf(t.priority, TicketPriority.options)),
    check('ticket_resolution_path_valid', nullOrOneOf(t.resolutionPath, ResolutionPath.options)),
    // Which transitions are legal is a service rule; that a terminal state
    // carries its timestamp is not.
    check(
      'ticket_closed_has_timestamp',
      sql`(${t.status} = 'CLOSED') = (${t.closedAt} IS NOT NULL)`,
    ),
    check(
      'ticket_resolved_before_closed',
      sql`${t.resolvedAt} IS NULL OR ${t.closedAt} IS NULL OR ${t.resolvedAt} <= ${t.closedAt}`,
    ),
    index('ticket_consumer_id_index').on(t.consumerId),
    index('ticket_assignee_id_index').on(t.assigneeId),
    index('ticket_sector_id_status_index').on(t.sectorId, t.status),
    index('ticket_category_id_index').on(t.categoryId),
  ],
);

/**
 * The andamento: append-only, because a history that could be edited would
 * not be evidence of anything. Consumers and employees are separate tables, so
 * no single foreign key fits `actor_id`; `actor_kind` disambiguates it.
 */
export const ticketEvent = pgTable(
  'ticket_event',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    ticketId: uuid('ticket_id').notNull(),
    kind: varchar('kind', { length: 32, enum: values(TicketEventKind) }).notNull(),
    actorKind: varchar('actor_kind', { length: 16, enum: values(ActorKind) }).notNull(),
    actorId: uuid('actor_id'),
    note: varchar('note', { length: 500 }),
    occurredAt: timestamptz('occurred_at').notNull(),
  },
  (t) => [
    foreignKey({
      name: 'ticket_event_ticket_fk',
      columns: [t.ticketId],
      foreignColumns: [ticket.id],
    }),
    check('ticket_event_actor_kind_valid', oneOf(t.actorKind, ActorKind.options)),
    check('ticket_event_actor_id_matches_kind', actorIdMatchesKind(t.actorKind, t.actorId)),
    check('ticket_event_kind_valid', oneOf(t.kind, TicketEventKind.options)),
    index('ticket_event_ticket_id_occurred_at_index').on(t.ticketId, t.occurredAt),
  ],
);

/**
 * A conversa. One per chamado per type, so what was said during mediation
 * stays a set of rows rather than a date range.
 */
export const conversation = pgTable(
  'conversation',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    ticketId: uuid('ticket_id').notNull(),
    type: varchar('type', { length: 16, enum: values(ConversationType) }).notNull(),
    openedAt: timestamptz('opened_at').notNull(),
    closedAt: timestamptz('closed_at'),
  },
  (t) => [
    foreignKey({
      name: 'conversation_ticket_fk',
      columns: [t.ticketId],
      foreignColumns: [ticket.id],
    }),
    check('conversation_type_valid', oneOf(t.type, ConversationType.options)),
    unique('conversation_ticket_type_unique').on(t.ticketId, t.type),
    check(
      'conversation_closed_after_opened',
      sql`${t.closedAt} IS NULL OR ${t.closedAt} >= ${t.openedAt}`,
    ),
  ],
);

export const message = pgTable(
  'message',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    conversationId: uuid('conversation_id').notNull(),
    authorKind: varchar('author_kind', { length: 16, enum: values(ActorKind) }).notNull(),
    authorId: uuid('author_id'),
    content: text('content').notNull(),
    sentAt: timestamptz('sent_at').notNull(),
  },
  (t) => [
    foreignKey({
      name: 'message_conversation_fk',
      columns: [t.conversationId],
      foreignColumns: [conversation.id],
    }),
    check('message_author_kind_valid', oneOf(t.authorKind, ActorKind.options)),
    check('message_author_id_matches_kind', actorIdMatchesKind(t.authorKind, t.authorId)),
    index('message_conversation_id_sent_at_index').on(t.conversationId, t.sentAt),
  ],
);

/**
 * Metadata only: the bytes live behind the storage port under `storage_key`.
 * A file belongs to the chamado ("Anexar mídia") or to a message, never both.
 * `sha256` is for integrity, not deduplication: access follows the owner, so
 * two consumers filing the same photo must not share a row.
 */
export const attachment = pgTable(
  'attachment',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    ticketId: uuid('ticket_id'),
    messageId: uuid('message_id'),
    storageKey: varchar('storage_key', { length: 255 }).notNull(),
    // As supplied by the uploader, cleaned: a label, never a path.
    filename: varchar('filename', { length: 255 }).notNull(),
    contentType: varchar('content_type', { length: 255 }).notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    sha256: char('sha256', { length: 64 }).notNull(),
    uploadedByKind: varchar('uploaded_by_kind', { length: 16, enum: values(ActorKind) }).notNull(),
    uploadedById: uuid('uploaded_by_id'),
    uploadedAt: timestamptz('uploaded_at').notNull(),
  },
  (t) => [
    unique('attachment_storage_key_unique').on(t.storageKey),
    foreignKey({
      name: 'attachment_ticket_fk',
      columns: [t.ticketId],
      foreignColumns: [ticket.id],
    }),
    foreignKey({
      name: 'attachment_message_fk',
      columns: [t.messageId],
      foreignColumns: [message.id],
    }),
    check(
      'attachment_has_exactly_one_owner',
      sql`(${t.ticketId} IS NULL) <> (${t.messageId} IS NULL)`,
    ),
    check('attachment_size_positive', sql`${t.sizeBytes} > 0`),
    check('attachment_sha256_hex', sql`${t.sha256} ~ '^[0-9a-f]{64}$'`),
    check('attachment_uploaded_by_kind_valid', oneOf(t.uploadedByKind, ActorKind.options)),
    check(
      'attachment_uploaded_by_id_matches_kind',
      actorIdMatchesKind(t.uploadedByKind, t.uploadedById),
    ),
    index('attachment_ticket_id_index').on(t.ticketId),
    index('attachment_message_id_index').on(t.messageId),
  ],
);

export type Role = typeof role.$inferSelect;
export type Consumer = typeof consumer.$inferSelect;
export type Employee = typeof employee.$inferSelect;
export type Sector = typeof sector.$inferSelect;
export type Category = typeof category.$inferSelect;
export type Ticket = typeof ticket.$inferSelect;
export type TicketEvent = typeof ticketEvent.$inferSelect;
export type Conversation = typeof conversation.$inferSelect;
export type Message = typeof message.$inferSelect;
export type Attachment = typeof attachment.$inferSelect;
