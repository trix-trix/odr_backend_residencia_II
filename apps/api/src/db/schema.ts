// Single source for migrations. Rules that must hold whoever writes a row are
// CHECK constraints here, not service code. Constraint names are referenced by
// tests, so keep them stable. Every table has a `version` that updates must
// match and increment.
//
// Many companies share this schema. Every table but `company` carries a
// `company_id`, and PostgreSQL row-level security (drizzle/0004, not modelled
// here) confines the request path to one company's rows. References between
// tables are composite, (company_id, x_id) -> parent (company_id, id), so a row
// cannot point into another company even for a writer that bypasses RLS. A new
// company-owned table needs the same: the column, a UNIQUE (company_id, id)
// if anything references it, composite foreign keys, and a migration that
// grants it to `residencia_app` and enables RLS with the isolation policy.
import {
  AccessScope,
  ActorKind,
  AgreementParty,
  AgreementStatus,
  AttachmentStatus,
  AuditAction,
  ClimateQuestionType,
  CompanyAiProvider,
  ConversationType,
  ExternalSignatureStatus,
  MEDIATION_DEADLINE_MAX_DAYS,
  MediationStatus,
  ResolutionPath,
  NotificationType,
  RoleCode,
  SatisfactionStatus,
  SignatureProvider,
  SurveyStatus,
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
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { toMask } from '../modules/permissions/permissions';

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

// A customer of the hosted service. Not row-secured: the request path looks it
// up by slug before it knows which company it serves. `cpf_cnpj` is not unique,
// because anyone can sign up and a squatter must not block the real company.
export const company = pgTable(
  'company',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    slug: varchar('slug', { length: 40 }).notNull(),
    legalName: varchar('legal_name', { length: 200 }).notNull(),
    tradeName: varchar('trade_name', { length: 200 }).notNull(),
    cpfCnpj: varchar('cpf_cnpj', { length: 14 }).notNull(),
    enabled: boolean('enabled').notNull().default(true),
    createdAt: timestamptz('created_at').notNull(),
    updatedAt: timestamptz('updated_at').notNull(),
  },
  (t) => [
    unique('company_slug_unique').on(t.slug),
    check('company_slug_valid', sql`${t.slug} ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'`),
    check('company_cpf_cnpj_digits', sql`${t.cpfCnpj} ~ '^([0-9]{11}|[0-9]{14})$'`),
  ],
);

const companyOwner = (name: string, column: AnyPgColumn) =>
  foreignKey({ name, columns: [column], foreignColumns: [company.id] });

// Staff cargos. Code finds the seeded ones by `code`; `name` is editable.
export const role = pgTable(
  'role',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    companyId: uuid('company_id').notNull(),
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
    unique('role_company_id_id_unique').on(t.companyId, t.id),
    unique('role_code_unique').on(t.companyId, t.code),
    unique('role_name_unique').on(t.companyId, t.name),
    companyOwner('role_company_fk', t.companyId),
    check('role_code_valid', nullOrOneOf(t.code, RoleCode.options)),
    check('role_scope_valid', oneOf(t.scope, AccessScope.options)),
    check('role_permission_mask_non_negative', sql`${t.permissionMask} >= 0`),
    // Whoever can configure the installation must reach all of it. The bit comes from the
    // permission enum's mapping, never a literal of its own.
    check(
      'role_configure_needs_installation_scope',
      sql`${t.scope} = 'INSTALLATION' OR (${t.permissionMask} & ${sql.raw(toMask(['INSTALLATION_CONFIGURE']).toString())}) = 0`,
    ),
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
    companyId: uuid('company_id').notNull(),
    name: varchar('name', { length: 120 }),
    cpf: varchar('cpf', { length: 11 }),
    email: varchar('email', { length: 254 }),
    phone: varchar('phone', { length: 20 }),
    passwordHash: varchar('password_hash', { length: 512 }),
    keySelector: varchar('key_selector', { length: 32 }),
    keyVerifierHash: varchar('key_verifier_hash', { length: 64 }),
    enabled: boolean('enabled').notNull().default(true),
    // Raised when every session must end (a password reset); a session holding an older value
    // is signed out on its next request (see currentAccount).
    sessionGeneration: integer('session_generation').notNull().default(0),
    createdAt: timestamptz('created_at').notNull(),
    updatedAt: timestamptz('updated_at').notNull(),
  },
  (t) => [
    unique('consumer_company_id_id_unique').on(t.companyId, t.id),
    unique('consumer_email_unique').on(t.companyId, t.email),
    unique('consumer_cpf_unique').on(t.companyId, t.cpf),
    // Global: the selector is looked up before the company is known to hold it.
    unique('consumer_key_selector_unique').on(t.keySelector),
    companyOwner('consumer_company_fk', t.companyId),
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

/**
 * A pending password reset. Only the SHA-256 of the token is kept, so a database reader cannot use
 * one; the token itself exists only in the e-mail. Single use, and short-lived.
 */
export const passwordResetToken = pgTable(
  'password_reset_token',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    companyId: uuid('company_id').notNull(),
    consumerId: uuid('consumer_id').notNull(),
    tokenHash: varchar('token_hash', { length: 64 }).notNull(),
    expiresAt: timestamptz('expires_at').notNull(),
    usedAt: timestamptz('used_at'),
    createdAt: timestamptz('created_at').notNull(),
  },
  (t) => [
    // Global: the token is random, like the access-key selector.
    unique('password_reset_token_hash_unique').on(t.tokenHash),
    companyOwner('password_reset_token_company_fk', t.companyId),
    foreignKey({
      name: 'password_reset_token_consumer_fk',
      columns: [t.companyId, t.consumerId],
      foreignColumns: [consumer.companyId, consumer.id],
    }).onDelete('cascade'),
    index('password_reset_token_consumer_index').on(t.companyId, t.consumerId),
  ],
);

export const sector = pgTable(
  'sector',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    companyId: uuid('company_id').notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    description: varchar('description', { length: 255 }),
    enabled: boolean('enabled').notNull().default(true),
    createdAt: timestamptz('created_at').notNull(),
    updatedAt: timestamptz('updated_at').notNull(),
  },
  (t) => [
    unique('sector_company_id_id_unique').on(t.companyId, t.id),
    unique('sector_name_unique').on(t.companyId, t.name),
    companyOwner('sector_company_fk', t.companyId),
  ],
);

// No password: staff sign in through Gov.br and are matched on the verified
// CPF. `gov_sub` is bound on first login.
export const employee = pgTable(
  'employee',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    companyId: uuid('company_id').notNull(),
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
    unique('employee_company_id_id_unique').on(t.companyId, t.id),
    // Per company: one person may be staff in several.
    unique('employee_cpf_unique').on(t.companyId, t.cpf),
    unique('employee_gov_sub_unique').on(t.companyId, t.govSub),
    companyOwner('employee_company_fk', t.companyId),
    check('employee_cpf_digits', sql`${t.cpf} ~ '^[0-9]{11}$'`),
    check('employee_email_normalized', normalizedEmail(t.email)),
    foreignKey({
      name: 'employee_role_fk',
      columns: [t.companyId, t.roleId],
      foreignColumns: [role.companyId, role.id],
    }),
    foreignKey({
      name: 'employee_sector_fk',
      columns: [t.companyId, t.sectorId],
      foreignColumns: [sector.companyId, sector.id],
    }),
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
    companyId: uuid('company_id').notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    description: varchar('description', { length: 255 }),
    defaultSectorId: uuid('default_sector_id'),
    defaultPriority: varchar('default_priority', { length: 16, enum: values(TicketPriority) }),
    enabled: boolean('enabled').notNull().default(true),
    createdAt: timestamptz('created_at').notNull(),
    updatedAt: timestamptz('updated_at').notNull(),
  },
  (t) => [
    unique('category_company_id_id_unique').on(t.companyId, t.id),
    unique('category_name_unique').on(t.companyId, t.name),
    companyOwner('category_company_fk', t.companyId),
    foreignKey({
      name: 'category_default_sector_fk',
      columns: [t.companyId, t.defaultSectorId],
      foreignColumns: [sector.companyId, sector.id],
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
    companyId: uuid('company_id').notNull(),
    type: varchar('type', { length: 16, enum: values(TicketType) }).notNull(),
    categoryId: uuid('category_id').notNull(),
    problem: varchar('problem', { length: 255 }).notNull(),
    details: text('details'),
    incidentDate: date('incident_date', { mode: 'string' }),
    involved: varchar('involved', { length: 500 }),
    proposedSolution: varchar('proposed_solution', { length: 1000 }),
    submissionKey: uuid('submission_key'),
    submissionHash: varchar('submission_hash', { length: 64 }),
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
    firstResponseDueAt: timestamptz('first_response_due_at').notNull(),
    firstRespondedAt: timestamptz('first_responded_at'),
    consumerReplyDueAt: timestamptz('consumer_reply_due_at'),
    slaBreachedAt: timestamptz('sla_breached_at'),
  },
  (t) => [
    unique('ticket_company_id_id_unique').on(t.companyId, t.id),
    // Global, like every random value: no two companies hold the same code.
    unique('ticket_tracking_code_unique').on(t.trackingCode),
    unique('ticket_submission_unique').on(t.companyId, t.consumerId, t.submissionKey),
    companyOwner('ticket_company_fk', t.companyId),
    foreignKey({
      name: 'ticket_category_fk',
      columns: [t.companyId, t.categoryId],
      foreignColumns: [category.companyId, category.id],
    }),
    foreignKey({
      name: 'ticket_consumer_fk',
      columns: [t.companyId, t.consumerId],
      foreignColumns: [consumer.companyId, consumer.id],
    }),
    foreignKey({
      name: 'ticket_sector_fk',
      columns: [t.companyId, t.sectorId],
      foreignColumns: [sector.companyId, sector.id],
    }),
    foreignKey({
      name: 'ticket_assignee_fk',
      columns: [t.companyId, t.assigneeId],
      foreignColumns: [employee.companyId, employee.id],
    }),
    check('ticket_type_valid', oneOf(t.type, TicketType.options)),
    check('ticket_status_valid', oneOf(t.status, TicketStatus.options)),
    check('ticket_priority_valid', nullOrOneOf(t.priority, TicketPriority.options)),
    check('ticket_resolution_path_valid', nullOrOneOf(t.resolutionPath, ResolutionPath.options)),
    check(
      'ticket_submission_complete',
      sql`(${t.submissionKey} IS NULL) = (${t.submissionHash} IS NULL)`,
    ),
    check(
      'ticket_submission_hash_format',
      sql`${t.submissionHash} IS NULL OR ${t.submissionHash} ~ '^[0-9a-f]{64}$'`,
    ),
    // The contract encodes a date as 0001-01-01 to 9999-12-31; PostgreSQL accepts more.
    check(
      'ticket_incident_date_in_range',
      sql`${t.incidentDate} IS NULL OR ${t.incidentDate} BETWEEN '0001-01-01' AND '9999-12-31'`,
    ),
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
    index('ticket_sla_overdue_index')
      .on(t.companyId, t.firstResponseDueAt)
      .where(sql`${t.firstRespondedAt} IS NULL AND ${t.slaBreachedAt} IS NULL`),
  ],
);

// The andamento. Append-only: a history that could be edited proves nothing.
export const ticketEvent = pgTable(
  'ticket_event',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    companyId: uuid('company_id').notNull(),
    ticketId: uuid('ticket_id').notNull(),
    kind: varchar('kind', { length: 32, enum: values(TicketEventKind) }).notNull(),
    actorKind: varchar('actor_kind', { length: 16, enum: values(ActorKind) }).notNull(),
    actorId: uuid('actor_id'),
    note: varchar('note', { length: 500 }),
    // Whether staff marked the note for the consumer. Consumers also see notes they wrote and the
    // text of the kinds addressed to them (see `noteVisibleToConsumer`); every other note is internal.
    notePublic: boolean('note_public').notNull().default(false),
    occurredAt: timestamptz('occurred_at').notNull(),
  },
  (t) => [
    companyOwner('ticket_event_company_fk', t.companyId),
    foreignKey({
      name: 'ticket_event_ticket_fk',
      columns: [t.companyId, t.ticketId],
      foreignColumns: [ticket.companyId, ticket.id],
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
    companyId: uuid('company_id').notNull(),
    ticketId: uuid('ticket_id').notNull(),
    type: varchar('type', { length: 16, enum: values(ConversationType) }).notNull(),
    openedAt: timestamptz('opened_at').notNull(),
    closedAt: timestamptz('closed_at'),
  },
  (t) => [
    unique('conversation_company_id_id_unique').on(t.companyId, t.id),
    companyOwner('conversation_company_fk', t.companyId),
    foreignKey({
      name: 'conversation_ticket_fk',
      columns: [t.companyId, t.ticketId],
      foreignColumns: [ticket.companyId, ticket.id],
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
    companyId: uuid('company_id').notNull(),
    conversationId: uuid('conversation_id').notNull(),
    authorKind: varchar('author_kind', { length: 16, enum: values(ActorKind) }).notNull(),
    authorId: uuid('author_id'),
    content: text('content').notNull(),
    sentAt: timestamptz('sent_at').notNull(),
  },
  (t) => [
    unique('message_company_id_id_unique').on(t.companyId, t.id),
    companyOwner('message_company_fk', t.companyId),
    foreignKey({
      name: 'message_conversation_fk',
      columns: [t.companyId, t.conversationId],
      foreignColumns: [conversation.companyId, conversation.id],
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
    companyId: uuid('company_id').notNull(),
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
    companyOwner('attachment_company_fk', t.companyId),
    foreignKey({
      name: 'attachment_ticket_fk',
      columns: [t.companyId, t.ticketId],
      foreignColumns: [ticket.companyId, ticket.id],
    }),
    foreignKey({
      name: 'attachment_message_fk',
      columns: [t.companyId, t.messageId],
      foreignColumns: [message.companyId, message.id],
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

export type Company = typeof company.$inferSelect;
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

export const notification = pgTable(
  'notification',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    companyId: uuid('company_id').notNull(),
    consumerId: uuid('consumer_id'),
    employeeId: uuid('employee_id'),
    ticketId: uuid('ticket_id'),
    type: varchar('type', { length: 32, enum: values(NotificationType) }).notNull(),
    content: varchar('content', { length: 500 }).notNull(),
    readAt: timestamptz('read_at'),
    createdAt: timestamptz('created_at').notNull(),
  },
  (t) => [
    companyOwner('notification_company_fk', t.companyId),
    foreignKey({
      name: 'notification_consumer_fk',
      columns: [t.companyId, t.consumerId],
      foreignColumns: [consumer.companyId, consumer.id],
    }),
    foreignKey({
      name: 'notification_employee_fk',
      columns: [t.companyId, t.employeeId],
      foreignColumns: [employee.companyId, employee.id],
    }),
    foreignKey({
      name: 'notification_ticket_fk',
      columns: [t.companyId, t.ticketId],
      foreignColumns: [ticket.companyId, ticket.id],
    }),
    check(
      'notification_recipient_valid',
      sql`(${t.consumerId} IS NOT NULL)::int + (${t.employeeId} IS NOT NULL)::int = 1`,
    ),
    check('notification_type_valid', oneOf(t.type, NotificationType.options)),
    index('notification_consumer_index').on(t.companyId, t.consumerId),
    index('notification_employee_index').on(t.companyId, t.employeeId),
  ],
);

// The transactional outbox for notifications that leave the system (e-mail). Written in the same
// transaction as the in-app notification, then drained by a background worker through the Redis
// queue (retry + dead-letter). An internal lifecycle, not a client contract, so its statuses live
// here rather than in the contracts.
const OUTBOX_STATUSES = ['PENDING', 'QUEUED', 'SENT', 'FAILED', 'SKIPPED'] as const;

export const notificationOutbox = pgTable(
  'notification_outbox',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    companyId: uuid('company_id').notNull(),
    channel: varchar('channel', { length: 16 }).notNull(),
    recipientKind: varchar('recipient_kind', { length: 16, enum: values(ActorKind) }).notNull(),
    recipientId: uuid('recipient_id'),
    ticketId: uuid('ticket_id'),
    type: varchar('type', { length: 32, enum: values(NotificationType) }).notNull(),
    subject: varchar('subject', { length: 200 }).notNull(),
    body: text('body').notNull(),
    status: varchar('status', { length: 16, enum: OUTBOX_STATUSES }).notNull(),
    attempts: integer('attempts').notNull(),
    lastError: varchar('last_error', { length: 500 }),
    createdAt: timestamptz('created_at').notNull(),
    sentAt: timestamptz('sent_at'),
  },
  (t) => [
    companyOwner('notification_outbox_company_fk', t.companyId),
    foreignKey({
      name: 'notification_outbox_ticket_fk',
      columns: [t.companyId, t.ticketId],
      foreignColumns: [ticket.companyId, ticket.id],
    }),
    check('notification_outbox_channel_valid', oneOf(t.channel, ['EMAIL'])),
    check('notification_outbox_type_valid', oneOf(t.type, NotificationType.options)),
    check('notification_outbox_status_valid', oneOf(t.status, OUTBOX_STATUSES)),
    // A real recipient is required: unlike a ticket event, the outbox never records a system action.
    check(
      'notification_outbox_recipient_kind_valid',
      oneOf(t.recipientKind, ['CONSUMER', 'EMPLOYEE']),
    ),
    check('notification_outbox_recipient_present', sql`${t.recipientId} IS NOT NULL`),
    index('notification_outbox_status_index').on(t.status),
  ],
);

// One satisfaction survey per chamado, created PENDING when the ticket is resolved and answered
// once by its consumer. It does not gate closure (see TODO.md).
export const satisfactionSurvey = pgTable(
  'satisfaction_survey',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    companyId: uuid('company_id').notNull(),
    ticketId: uuid('ticket_id').notNull(),
    consumerId: uuid('consumer_id').notNull(),
    status: varchar('status', { length: 16, enum: values(SatisfactionStatus) }).notNull(),
    score: integer('score'),
    comment: varchar('comment', { length: 2000 }),
    createdAt: timestamptz('created_at').notNull(),
    answeredAt: timestamptz('answered_at'),
  },
  (t) => [
    // One survey per chamado.
    unique('satisfaction_survey_ticket_unique').on(t.companyId, t.ticketId),
    companyOwner('satisfaction_survey_company_fk', t.companyId),
    foreignKey({
      name: 'satisfaction_survey_ticket_fk',
      columns: [t.companyId, t.ticketId],
      foreignColumns: [ticket.companyId, ticket.id],
    }),
    foreignKey({
      name: 'satisfaction_survey_consumer_fk',
      columns: [t.companyId, t.consumerId],
      foreignColumns: [consumer.companyId, consumer.id],
    }),
    check('satisfaction_survey_status_valid', oneOf(t.status, SatisfactionStatus.options)),
    check('satisfaction_survey_score_range', sql`${t.score} IS NULL OR ${t.score} BETWEEN 1 AND 5`),
    // Answered exactly when a score and a timestamp are present.
    check(
      'satisfaction_survey_answered_complete',
      sql`(${t.status} = 'ANSWERED') = (${t.score} IS NOT NULL AND ${t.answeredAt} IS NOT NULL)`,
    ),
    index('satisfaction_survey_status_index').on(t.companyId, t.status),
  ],
);

// A company's visual identity, terms and support channels: at most one row per company, created by
// the first administrator edit. Its legal identity stays on `company`. The public read serves it to
// any visitor naming the company, so nothing here may be private.
const hexColor = (column: AnyPgColumn): SQL =>
  sql`${column} IS NULL OR ${column} ~ '^#[0-9a-fA-F]{6}$'`;

export const companyBranding = pgTable(
  'company_branding',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    companyId: uuid('company_id').notNull(),
    logoUrl: varchar('logo_url', { length: 500 }),
    primaryColor: varchar('primary_color', { length: 7 }),
    secondaryColor: varchar('secondary_color', { length: 7 }),
    backgroundColor: varchar('background_color', { length: 7 }),
    termsOfUse: text('terms_of_use'),
    supportChannels: text('support_channels'),
    createdAt: timestamptz('created_at').notNull(),
    updatedAt: timestamptz('updated_at').notNull(),
  },
  (t) => [
    unique('company_branding_company_unique').on(t.companyId),
    companyOwner('company_branding_company_fk', t.companyId),
    check('company_branding_primary_color_hex', hexColor(t.primaryColor)),
    check('company_branding_secondary_color_hex', hexColor(t.secondaryColor)),
    check('company_branding_background_color_hex', hexColor(t.backgroundColor)),
    // Rendered as an image source by every client, so no javascript: or data: URLs.
    check(
      'company_branding_logo_url_http',
      sql`${t.logoUrl} IS NULL OR ${t.logoUrl} ~ '^https?://'`,
    ),
  ],
);

// A company's own AI provider. The key is sealed with AI_SECRETS_KEY (lib/secret-box.ts), bound to
// the company id, and never returned; `api_key_hint` holds its last four characters for display.
export const companyAiSettings = pgTable(
  'company_ai_settings',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    companyId: uuid('company_id').notNull(),
    enabled: boolean('enabled').notNull().default(false),
    provider: varchar('provider', { length: 16, enum: values(CompanyAiProvider) }).notNull(),
    model: varchar('model', { length: 100 }).notNull(),
    customBaseUrl: varchar('custom_base_url', { length: 500 }),
    apiKeyCiphertext: text('api_key_ciphertext'),
    apiKeyHint: varchar('api_key_hint', { length: 4 }),
    createdAt: timestamptz('created_at').notNull(),
    updatedAt: timestamptz('updated_at').notNull(),
  },
  (t) => [
    unique('company_ai_settings_company_unique').on(t.companyId),
    companyOwner('company_ai_settings_company_fk', t.companyId),
    check('company_ai_settings_provider_valid', oneOf(t.provider, CompanyAiProvider.options)),
    check(
      'company_ai_settings_custom_base_url_https',
      sql`${t.customBaseUrl} IS NULL OR ${t.customBaseUrl} ~ '^https://'`,
    ),
    check(
      'company_ai_settings_key_and_hint',
      sql`(${t.apiKeyCiphertext} IS NULL) = (${t.apiKeyHint} IS NULL)`,
    ),
    // Turned on only with a key to use.
    check(
      'company_ai_settings_enabled_needs_key',
      sql`NOT ${t.enabled} OR ${t.apiKeyCiphertext} IS NOT NULL`,
    ),
  ],
);

export type CompanyAiSettings = typeof companyAiSettings.$inferSelect;

// A company's mediation deadlines in calendar days. No row means the defaults.
export const companyMediationSettings = pgTable(
  'company_mediation_settings',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    companyId: uuid('company_id').notNull(),
    responseDays: integer('response_days').notNull(),
    agreementAcceptanceDays: integer('agreement_acceptance_days').notNull(),
    createdAt: timestamptz('created_at').notNull(),
    updatedAt: timestamptz('updated_at').notNull(),
  },
  (t) => [
    unique('company_mediation_settings_company_unique').on(t.companyId),
    companyOwner('company_mediation_settings_company_fk', t.companyId),
    check(
      'company_mediation_settings_response_days_range',
      sql`${t.responseDays} BETWEEN 1 AND ${sql.raw(String(MEDIATION_DEADLINE_MAX_DAYS))}`,
    ),
    check(
      'company_mediation_settings_acceptance_days_range',
      sql`${t.agreementAcceptanceDays} BETWEEN 1 AND ${sql.raw(String(MEDIATION_DEADLINE_MAX_DAYS))}`,
    ),
  ],
);

export type NotificationOutbox = typeof notificationOutbox.$inferSelect;
export type SatisfactionSurvey = typeof satisfactionSurvey.$inferSelect;
export type CompanyBrandingRow = typeof companyBranding.$inferSelect;

// A chamado's mediation phase. The ticket stays the aggregate (its status says IN_MEDIATION and its
// andamento records each step); this row holds what the phase needs beyond that: who mediates, the
// refusal, the conversation and the timestamps. At most one is active per chamado at a time.
const ACTIVE_MEDIATION: readonly MediationStatus[] = [
  'FORWARDED',
  'IN_PROGRESS',
  'AGREEMENT_PENDING',
];

export const mediation = pgTable(
  'mediation',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    companyId: uuid('company_id').notNull(),
    ticketId: uuid('ticket_id').notNull(),
    mediatorId: uuid('mediator_id'),
    conversationId: uuid('conversation_id'),
    status: varchar('status', { length: 24, enum: values(MediationStatus) }).notNull(),
    refusalJustification: varchar('refusal_justification', { length: 1000 }),
    responseDeadlineAt: timestamptz('response_deadline_at'),
    startedAt: timestamptz('started_at'),
    closedAt: timestamptz('closed_at'),
    createdAt: timestamptz('created_at').notNull(),
    updatedAt: timestamptz('updated_at').notNull(),
  },
  (t) => [
    unique('mediation_company_id_id_unique').on(t.companyId, t.id),
    companyOwner('mediation_company_fk', t.companyId),
    foreignKey({
      name: 'mediation_ticket_fk',
      columns: [t.companyId, t.ticketId],
      foreignColumns: [ticket.companyId, ticket.id],
    }),
    foreignKey({
      name: 'mediation_mediator_fk',
      columns: [t.companyId, t.mediatorId],
      foreignColumns: [employee.companyId, employee.id],
    }),
    foreignKey({
      name: 'mediation_conversation_fk',
      columns: [t.companyId, t.conversationId],
      foreignColumns: [conversation.companyId, conversation.id],
    }),
    // Two concurrent forwards cannot both open a mediation on one chamado.
    uniqueIndex('mediation_one_active_per_ticket')
      .on(t.companyId, t.ticketId)
      .where(oneOf(t.status, ACTIVE_MEDIATION)),
    check('mediation_status_valid', oneOf(t.status, MediationStatus.options)),
    check(
      'mediation_refused_has_justification',
      sql`(${t.status} = 'REFUSED') = (${t.refusalJustification} IS NOT NULL)`,
    ),
    check(
      'mediation_closed_has_timestamp',
      sql`(${t.status} IN ('CLOSED', 'REFUSED', 'DEADLINE_EXPIRED')) = (${t.closedAt} IS NOT NULL)`,
    ),
    check(
      'mediation_started_before_closed',
      sql`${t.startedAt} IS NULL OR ${t.closedAt} IS NULL OR ${t.startedAt} <= ${t.closedAt}`,
    ),
    index('mediation_company_id_status_index').on(t.companyId, t.status),
    index('mediation_ticket_id_index').on(t.ticketId),
    index('mediation_mediator_id_index').on(t.mediatorId),
  ],
);

// Terms put to the parties. `terms_hash` is the SHA-256 of `terms`, which a party must echo to
// accept, so nobody accepts a text other than the one they were shown. It takes effect only once
// every party in agreement_acceptance has accepted.
export const agreement = pgTable(
  'agreement',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    companyId: uuid('company_id').notNull(),
    ticketId: uuid('ticket_id').notNull(),
    mediationId: uuid('mediation_id'),
    terms: text('terms').notNull(),
    termsHash: varchar('terms_hash', { length: 64 }).notNull(),
    status: varchar('status', { length: 16, enum: values(AgreementStatus) }).notNull(),
    acceptanceDeadlineAt: timestamptz('acceptance_deadline_at').notNull(),
    createdAt: timestamptz('created_at').notNull(),
    effectiveAt: timestamptz('effective_at'),
    signatureProvider: varchar('signature_provider', {
      length: 16,
      enum: values(SignatureProvider),
    })
      .notNull()
      .default('INTERNAL'),
    externalEnvelopeId: varchar('external_envelope_id', { length: 160 }),
    externalSigningUrl: varchar('external_signing_url', { length: 500 }),
    externalStatus: varchar('external_status', {
      length: 16,
      enum: values(ExternalSignatureStatus),
    })
      .notNull()
      .default('NONE'),
  },
  (t) => [
    unique('agreement_company_id_id_unique').on(t.companyId, t.id),
    companyOwner('agreement_company_fk', t.companyId),
    foreignKey({
      name: 'agreement_ticket_fk',
      columns: [t.companyId, t.ticketId],
      foreignColumns: [ticket.companyId, ticket.id],
    }),
    foreignKey({
      name: 'agreement_mediation_fk',
      columns: [t.companyId, t.mediationId],
      foreignColumns: [mediation.companyId, mediation.id],
    }),
    // At most one offer awaits a consumer's answer per chamado at a time.
    uniqueIndex('agreement_one_pending_per_ticket')
      .on(t.companyId, t.ticketId)
      .where(sql`${t.status} = 'PENDING'`),
    check('agreement_status_valid', oneOf(t.status, AgreementStatus.options)),
    check('agreement_terms_hash_format', sql`${t.termsHash} ~ '^[0-9a-f]{64}$'`),
    check(
      'agreement_signature_provider_valid',
      oneOf(t.signatureProvider, SignatureProvider.options),
    ),
    check(
      'agreement_external_status_valid',
      oneOf(t.externalStatus, ExternalSignatureStatus.options),
    ),
    check(
      'agreement_effective_has_timestamp',
      sql`(${t.status} = 'EFFECTIVE') = (${t.effectiveAt} IS NOT NULL)`,
    ),
    index('agreement_ticket_id_index').on(t.ticketId),
    index('agreement_mediation_id_index').on(t.mediationId),
    index('agreement_external_envelope_id_index').on(t.externalEnvelopeId),
  ],
);

// One row per party an agreement needs; `accepted` is null until that party answers.
export const agreementAcceptance = pgTable(
  'agreement_acceptance',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    companyId: uuid('company_id').notNull(),
    agreementId: uuid('agreement_id').notNull(),
    party: varchar('party', { length: 16, enum: values(AgreementParty) }).notNull(),
    accepted: boolean('accepted'),
    acceptedAt: timestamptz('accepted_at'),
    signerName: varchar('signer_name', { length: 160 }),
    signerIdentifier: varchar('signer_identifier', { length: 64 }),
    signerDocumentHash: varchar('signer_document_hash', { length: 64 }),
    signerIp: varchar('signer_ip', { length: 64 }),
    signerUserAgent: varchar('signer_user_agent', { length: 255 }),
    signatureHash: varchar('signature_hash', { length: 64 }),
    signatureProvider: varchar('signature_provider', {
      length: 16,
      enum: values(SignatureProvider),
    }),
    externalSignatureId: varchar('external_signature_id', { length: 160 }),
  },
  (t) => [
    unique('agreement_acceptance_unique').on(t.companyId, t.agreementId, t.party),
    companyOwner('agreement_acceptance_company_fk', t.companyId),
    foreignKey({
      name: 'agreement_acceptance_agreement_fk',
      columns: [t.companyId, t.agreementId],
      foreignColumns: [agreement.companyId, agreement.id],
    }),
    check('agreement_acceptance_party_valid', oneOf(t.party, AgreementParty.options)),
    check(
      'agreement_acceptance_answered_has_timestamp',
      sql`(${t.accepted} IS NULL) = (${t.acceptedAt} IS NULL)`,
    ),
    check(
      'agreement_acceptance_signature_hash_format',
      sql`${t.signatureHash} IS NULL OR ${t.signatureHash} ~ '^[0-9a-f]{64}$'`,
    ),
  ],
);

export type Mediation = typeof mediation.$inferSelect;
export type Agreement = typeof agreement.$inferSelect;
export type AgreementAcceptance = typeof agreementAcceptance.$inferSelect;

// Externally signed PAdES/PKCS#7 PDF uploaded by a party via presigned URL.
// Reserved as PENDING until the server verifies magic bytes, size, SHA-256, and cryptographic
// PAdES/PKCS#7 integrity; promoted to READY atomically with the party's acceptance.
export const agreementSignedDocument = pgTable(
  'agreement_signed_document',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    companyId: uuid('company_id').notNull(),
    agreementId: uuid('agreement_id').notNull(),
    party: varchar('party', { length: 16, enum: values(AgreementParty) }).notNull(),
    status: varchar('status', { length: 16, enum: values(AttachmentStatus) }).notNull(),
    uploadExpiresAt: timestamptz('upload_expires_at'),
    storageKey: varchar('storage_key', { length: 255 }).notNull(),
    filename: varchar('filename', { length: 255 }).notNull(),
    contentType: varchar('content_type', { length: 255 }).notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    sha256: char('sha256', { length: 64 }),
    signerCommonName: varchar('signer_common_name', { length: 160 }),
    issuerCommonName: varchar('issuer_common_name', { length: 160 }),
    certificateSerial: varchar('certificate_serial', { length: 128 }),
    certificateSigningTime: timestamptz('certificate_signing_time'),
    digestAlgorithm: varchar('digest_algorithm', { length: 32 }),
    uploadedByKind: varchar('uploaded_by_kind', { length: 16, enum: values(ActorKind) }).notNull(),
    uploadedById: uuid('uploaded_by_id'),
    uploadedAt: timestamptz('uploaded_at').notNull(),
    verifiedAt: timestamptz('verified_at'),
  },
  (t) => [
    unique('agreement_signed_document_storage_key_unique').on(t.storageKey),
    uniqueIndex('agreement_signed_document_one_ready_per_party')
      .on(t.companyId, t.agreementId, t.party)
      .where(sql`${t.status} = 'READY'`),
    companyOwner('agreement_signed_document_company_fk', t.companyId),
    foreignKey({
      name: 'agreement_signed_document_agreement_fk',
      columns: [t.companyId, t.agreementId],
      foreignColumns: [agreement.companyId, agreement.id],
    }),
    foreignKey({
      name: 'agreement_signed_document_acceptance_fk',
      columns: [t.companyId, t.agreementId, t.party],
      foreignColumns: [
        agreementAcceptance.companyId,
        agreementAcceptance.agreementId,
        agreementAcceptance.party,
      ],
    }),
    check('agreement_signed_document_party_valid', oneOf(t.party, AgreementParty.options)),
    check('agreement_signed_document_status_valid', oneOf(t.status, AttachmentStatus.options)),
    check(
      'agreement_signed_document_pending_expires',
      sql`(${t.status} = 'PENDING') = (${t.uploadExpiresAt} IS NOT NULL)`,
    ),
    check(
      'agreement_signed_document_ready_verified',
      sql`(${t.status} = 'READY') = (${t.verifiedAt} IS NOT NULL AND ${t.sha256} IS NOT NULL AND ${t.signerCommonName} IS NOT NULL AND ${t.digestAlgorithm} IS NOT NULL)`,
    ),
    check('agreement_signed_document_size_positive', sql`${t.sizeBytes} > 0`),
    check('agreement_signed_document_pdf_only', sql`${t.contentType} = 'application/pdf'`),
    check(
      'agreement_signed_document_sha256_hex',
      sql`${t.sha256} IS NULL OR ${t.sha256} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'agreement_signed_document_uploaded_by_kind_valid',
      oneOf(t.uploadedByKind, ActorKind.options),
    ),
    check(
      'agreement_signed_document_uploaded_by_id_matches_kind',
      actorIdMatchesKind(t.uploadedByKind, t.uploadedById),
    ),
    index('agreement_signed_document_agreement_id_index').on(t.agreementId),
    index('agreement_signed_document_status_expires_index').on(t.status, t.uploadExpiresAt),
  ],
);

export type AgreementSignedDocument = typeof agreementSignedDocument.$inferSelect;

// Append-only LGPD audit trail recording sensitive exports and administrative role/employee changes.
// Never stores CPFs, passwords, or access keys in metadata.
export const auditLog = pgTable(
  'audit_log',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    companyId: uuid('company_id').notNull(),
    employeeId: uuid('employee_id').notNull(),
    action: varchar('action', { length: 48, enum: values(AuditAction) }).notNull(),
    targetType: varchar('target_type', { length: 32 }).notNull(),
    targetId: uuid('target_id'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull(),
    createdAt: timestamptz('created_at').notNull(),
  },
  (t) => [
    companyOwner('audit_log_company_fk', t.companyId),
    foreignKey({
      name: 'audit_log_employee_fk',
      columns: [t.companyId, t.employeeId],
      foreignColumns: [employee.companyId, employee.id],
    }),
    check('audit_log_action_valid', oneOf(t.action, AuditAction.options)),
    index('audit_log_company_created_index').on(t.companyId, t.createdAt, t.id),
  ],
);

export type AuditLog = typeof auditLog.$inferSelect;

// The staff climate survey (spec: .specs/features/employee-climate-survey). A cycle runs
// DRAFT -> OPEN -> CLOSED, at most one OPEN per company. Answers are anonymous by construction:
// `climate_survey_answer` holds no employee, no grouping of one person's answers and no time, and
// `climate_survey_participation`, which does name the employee, holds nothing that points at an
// answer. Keep it that way: any column added to either table can become a link between them.
export const climateSurvey = pgTable(
  'climate_survey',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    companyId: uuid('company_id').notNull(),
    title: varchar('title', { length: 200 }).notNull(),
    status: varchar('status', { length: 16, enum: values(SurveyStatus) }).notNull(),
    createdAt: timestamptz('created_at').notNull(),
    openedAt: timestamptz('opened_at'),
    closedAt: timestamptz('closed_at'),
  },
  (t) => [
    unique('climate_survey_company_id_id_unique').on(t.companyId, t.id),
    uniqueIndex('climate_survey_one_open_per_company')
      .on(t.companyId)
      .where(sql`${t.status} = 'OPEN'`),
    companyOwner('climate_survey_company_fk', t.companyId),
    check('climate_survey_status_valid', oneOf(t.status, SurveyStatus.options)),
    check('climate_survey_opened_unless_draft', sql`(${t.status} = 'DRAFT') = (${t.openedAt} IS NULL)`),
    check(
      'climate_survey_closed_when_closed',
      sql`(${t.status} = 'CLOSED') = (${t.closedAt} IS NOT NULL)`,
    ),
    index('climate_survey_company_created_index').on(t.companyId, t.createdAt),
  ],
);

// A cycle's questions, copied from the default set when the cycle is created, so results always
// refer to exactly what was asked.
export const climateSurveyQuestion = pgTable(
  'climate_survey_question',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    companyId: uuid('company_id').notNull(),
    surveyId: uuid('survey_id').notNull(),
    position: integer('position').notNull(),
    prompt: varchar('prompt', { length: 500 }).notNull(),
    answerType: varchar('answer_type', { length: 16, enum: values(ClimateQuestionType) }).notNull(),
    required: boolean('required').notNull(),
  },
  (t) => [
    // Target of the answer FK: an answer names a question of its own cycle.
    unique('climate_survey_question_survey_id_unique').on(t.companyId, t.surveyId, t.id),
    unique('climate_survey_question_position_unique').on(t.companyId, t.surveyId, t.position),
    companyOwner('climate_survey_question_company_fk', t.companyId),
    foreignKey({
      name: 'climate_survey_question_survey_fk',
      columns: [t.companyId, t.surveyId],
      foreignColumns: [climateSurvey.companyId, climateSurvey.id],
    }),
    check('climate_survey_question_answer_type_valid', oneOf(t.answerType, ClimateQuestionType.options)),
    check('climate_survey_question_position_positive', sql`${t.position} >= 1`),
  ],
);

// Who answered a cycle, only so no one answers twice. No timestamp, and nothing shared with the
// answers but the cycle.
export const climateSurveyParticipation = pgTable(
  'climate_survey_participation',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    companyId: uuid('company_id').notNull(),
    surveyId: uuid('survey_id').notNull(),
    employeeId: uuid('employee_id').notNull(),
  },
  (t) => [
    unique('climate_survey_participation_unique').on(t.companyId, t.surveyId, t.employeeId),
    companyOwner('climate_survey_participation_company_fk', t.companyId),
    foreignKey({
      name: 'climate_survey_participation_survey_fk',
      columns: [t.companyId, t.surveyId],
      foreignColumns: [climateSurvey.companyId, climateSurvey.id],
    }),
    foreignKey({
      name: 'climate_survey_participation_employee_fk',
      columns: [t.companyId, t.employeeId],
      foreignColumns: [employee.companyId, employee.id],
    }),
  ],
);

// One anonymous answer to one question: cycle, question and value, nothing else.
export const climateSurveyAnswer = pgTable(
  'climate_survey_answer',
  {
    id: uuid('id').primaryKey(),
    version: bigint('version', { mode: 'number' }).notNull(),
    companyId: uuid('company_id').notNull(),
    surveyId: uuid('survey_id').notNull(),
    questionId: uuid('question_id').notNull(),
    score: integer('score'),
    text: varchar('text', { length: 2000 }),
  },
  (t) => [
    companyOwner('climate_survey_answer_company_fk', t.companyId),
    foreignKey({
      name: 'climate_survey_answer_question_fk',
      columns: [t.companyId, t.surveyId, t.questionId],
      foreignColumns: [
        climateSurveyQuestion.companyId,
        climateSurveyQuestion.surveyId,
        climateSurveyQuestion.id,
      ],
    }),
    check('climate_survey_answer_one_value', sql`(${t.score} IS NULL) <> (${t.text} IS NULL)`),
    check('climate_survey_answer_score_range', sql`${t.score} IS NULL OR ${t.score} BETWEEN 1 AND 5`),
    index('climate_survey_answer_question_index').on(t.companyId, t.surveyId, t.questionId),
  ],
);

export type ClimateSurvey = typeof climateSurvey.$inferSelect;
export type ClimateSurveyQuestion = typeof climateSurveyQuestion.$inferSelect;
