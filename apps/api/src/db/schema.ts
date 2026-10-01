// Single source for migrations. Rules that must hold whoever writes a row are
// CHECK constraints here, not service code. Constraint names are referenced by
// tests, so keep them stable. Every table has a `version` that updates must
// match and increment.
import {
  AccessScope,
  ActorKind,
  AttachmentStatus,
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

const values = <T extends string>(schema: { readonly options: readonly T[] }) =>
  schema.options as [T, ...T[]];

const timestamptz = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

const oneOf = (column: AnyPgColumn, allowed: readonly string[]): SQL =>
  sql`${column} IN (${sql.join(
    allowed.map((value) => sql.raw(`'${value}'`)),
    sql.raw(', '),
  )})`;

const nullOrOneOf = (column: AnyPgColumn, allowed: readonly string[]): SQL =>
  sql`${column} IS NULL OR ${oneOf(column, allowed)}`;

const normalizedEmail = (column: AnyPgColumn): SQL =>
  sql`${column} IS NULL OR ${column} = LOWER(TRIM(${column}))`;

// Consumers and employees are separate tables, so "who" is a kind plus an id;
// the id is null exactly when the installation itself acted.
const actorIdMatchesKind = (kind: AnyPgColumn, id: AnyPgColumn): SQL =>
  sql`(${kind} = 'SYSTEM') = (${id} IS NULL)`;

// Staff cargos. Code finds the seeded ones by `code`; `name` is editable.
export const role = pgTable(
  'role',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    code: varchar('code', { length: 32, enum: values(RoleCode) }),
    name: varchar('name', { length: 80 }).notNull(),
    description: varchar('description', { length: 255 }),
    // drizzle-kit cannot serialise a bigint literal default, so it is SQL.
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
    check('role_system_has_code', sql`${t.systemRole} = FALSE OR ${t.code} IS NOT NULL`),
  ],
);

// Identity columns are nullable: an anonymous consumer holds only an access key,
// stored as an indexed selector plus a SHA-256 of the secret verifier.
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
    check(
      'consumer_password_credential_complete',
      sql`(${t.email} IS NULL AND ${t.passwordHash} IS NULL) OR (${t.email} IS NOT NULL AND ${t.passwordHash} IS NOT NULL)`,
    ),
    check(
      'consumer_key_credential_complete',
      sql`(${t.keySelector} IS NULL AND ${t.keyVerifierHash} IS NULL) OR (${t.keySelector} IS NOT NULL AND ${t.keyVerifierHash} IS NOT NULL)`,
    ),
    check(
      'consumer_has_a_credential',
      sql`${t.passwordHash} IS NOT NULL OR ${t.keyVerifierHash} IS NOT NULL`,
    ),
  ],
);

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

// No password: staff sign in through Gov.br and are matched on the verified
// CPF. `gov_sub` is bound on first login.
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

// The default sector and priority are suggestions for staff, not automatic rules.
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

// The chamado (reclamação, denúncia, caso). Whoever works it is the assignee;
// what happened to it is ticket_event.
export const ticket = pgTable(
  'ticket',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    type: varchar('type', { length: 16, enum: values(TicketType) }).notNull(),
    categoryId: uuid('category_id').notNull(),
    problem: varchar('problem', { length: 255 }).notNull(),
    details: text('details'),
    status: varchar('status', { length: 24, enum: values(TicketStatus) }).notNull(),
    priority: varchar('priority', { length: 16, enum: values(TicketPriority) }),
    consumerId: uuid('consumer_id').notNull(),
    // An identifier, not a credential: holding it must not grant reading the chamado.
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

// The andamento. Append-only: a history that could be edited proves nothing.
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

// One per chamado per type, so what was said during mediation stays separable.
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

// Metadata for a file in storage. It belongs to the chamado or to a message,
// never both. A PENDING row reserves room against the per-chamado limits until
// its upload URL expires; sha256 is filled in after the upload is confirmed.
export const attachment = pgTable(
  'attachment',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    ticketId: uuid('ticket_id'),
    messageId: uuid('message_id'),
    status: varchar('status', { length: 16, enum: values(AttachmentStatus) }).notNull(),
    uploadExpiresAt: timestamptz('upload_expires_at'),
    storageKey: varchar('storage_key', { length: 255 }).notNull(),
    filename: varchar('filename', { length: 255 }).notNull(),
    contentType: varchar('content_type', { length: 255 }).notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    sha256: char('sha256', { length: 64 }),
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
    check('attachment_status_valid', oneOf(t.status, AttachmentStatus.options)),
    check(
      'attachment_pending_expires',
      sql`(${t.status} = 'PENDING') = (${t.uploadExpiresAt} IS NOT NULL)`,
    ),
    check('attachment_size_positive', sql`${t.sizeBytes} > 0`),
    check('attachment_sha256_hex', sql`${t.sha256} IS NULL OR ${t.sha256} ~ '^[0-9a-f]{64}$'`),
    check('attachment_uploaded_by_kind_valid', oneOf(t.uploadedByKind, ActorKind.options)),
    check(
      'attachment_uploaded_by_id_matches_kind',
      actorIdMatchesKind(t.uploadedByKind, t.uploadedById),
    ),
    index('attachment_ticket_id_index').on(t.ticketId),
    index('attachment_message_id_index').on(t.messageId),
    index('attachment_status_upload_expires_at_index').on(t.status, t.uploadExpiresAt),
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
