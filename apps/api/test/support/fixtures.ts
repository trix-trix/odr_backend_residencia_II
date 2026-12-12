import { createHash, randomUUID } from 'node:crypto';

import type {
  AccessScope,
  ActorKind,
  ConversationType,
  Permission,
  RoleCode,
  TicketPriority,
} from '@residencia/contracts';
import { and, eq } from 'drizzle-orm';

import type { Database } from '../../src/db';
import { generateAccessKey, hashVerifier } from '../../src/modules/auth/access-key';
import { seedRoles } from '../../src/modules/companies/companies';
import { toMask } from '../../src/modules/permissions/permissions';
import { generateTrackingCode } from '../../src/modules/tickets/tracking-code';
import { DEFAULT_FIRST_RESPONSE_DAYS, addCalendarDays } from '../../src/modules/tickets/sla';
import {
  type Category,
  type ClimateSurvey,
  type ClimateSurveyQuestion,
  type Company,
  type Consumer,
  type Conversation,
  type Employee,
  type Message,
  type Role,
  type Sector,
  type Ticket,
  category,
  climateSurvey,
  climateSurveyQuestion,
  company,
  consumer,
  conversation,
  employee,
  message,
  role,
  sector,
  ticket,
} from '../../src/db/schema';

const timestamps = () => {
  const now = new Date();
  return { createdAt: now, updatedAt: now };
};

/** A company with its three seeded roles and no one else, as signup leaves it minus the admin. */
export async function insertCompany(db: Database, slug = 'test-company'): Promise<Company> {
  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(company)
      .values({
        id: randomUUID(),
        version: 0,
        slug,
        legalName: `${slug} Ltda`,
        tradeName: slug,
        cpfCnpj: '11222333000181',
        enabled: true,
        ...timestamps(),
      })
      .returning();
    await seedRoles(tx, created!.id);
    return created!;
  });
}

export async function insertSector(db: Database, companyId: string, name: string): Promise<Sector> {
  const [created] = await db
    .insert(sector)
    .values({ id: randomUUID(), version: 0, companyId, name, enabled: true, ...timestamps() })
    .returning();
  return created!;
}

export async function insertCategory(
  db: Database,
  companyId: string,
  name: string,
  defaults: { sectorId?: string; priority?: TicketPriority } = {},
): Promise<Category> {
  const [created] = await db
    .insert(category)
    .values({
      id: randomUUID(),
      version: 0,
      companyId,
      name,
      defaultSectorId: defaults.sectorId ?? null,
      defaultPriority: defaults.priority ?? null,
      enabled: true,
      ...timestamps(),
    })
    .returning();
  return created!;
}

export async function insertAnonymousConsumer(db: Database, companyId: string): Promise<Consumer> {
  const key = generateAccessKey();
  const [created] = await db
    .insert(consumer)
    .values({
      id: randomUUID(),
      version: 0,
      companyId,
      keySelector: key.selector,
      keyVerifierHash: hashVerifier(key.verifier),
      enabled: true,
      ...timestamps(),
    })
    .returning();
  return created!;
}

export async function insertEmployee(
  db: Database,
  values: {
    companyId: string;
    cpf: string;
    code: RoleCode;
    sectorId?: string | null;
    name?: string;
  },
): Promise<Employee> {
  const [seeded] = await db
    .select()
    .from(role)
    .where(and(eq(role.companyId, values.companyId), eq(role.code, values.code)));
  const [created] = await db
    .insert(employee)
    .values({
      id: randomUUID(),
      version: 0,
      companyId: values.companyId,
      name: values.name ?? `Staff ${values.code}`,
      cpf: values.cpf,
      roleId: seeded!.id,
      sectorId: values.sectorId ?? null,
      enabled: true,
      ...timestamps(),
    })
    .returning();
  return created!;
}

/** A role an administrator defined: no `code`, not a system role. */
export async function insertRole(
  db: Database,
  values: {
    companyId: string;
    name: string;
    permissions: readonly Permission[];
    scope?: AccessScope;
  },
): Promise<Role> {
  const [created] = await db
    .insert(role)
    .values({
      id: randomUUID(),
      version: 0,
      companyId: values.companyId,
      code: null,
      name: values.name,
      description: null,
      permissionMask: toMask(values.permissions),
      scope: values.scope ?? 'SECTOR',
      systemRole: false,
      ...timestamps(),
    })
    .returning();
  return created!;
}

/** An employee holding a given role, seeded or not. */
export async function insertEmployeeWithRole(
  db: Database,
  values: { companyId: string; cpf: string; roleId: string; sectorId?: string | null },
): Promise<Employee> {
  const [created] = await db
    .insert(employee)
    .values({
      id: randomUUID(),
      version: 0,
      companyId: values.companyId,
      name: `Staff ${values.cpf}`,
      cpf: values.cpf,
      roleId: values.roleId,
      sectorId: values.sectorId ?? null,
      enabled: true,
      ...timestamps(),
    })
    .returning();
  return created!;
}

/** A chamado's insert values, as intake would file it; tests override what they need. */
export function newTicket(
  values: Pick<typeof ticket.$inferInsert, 'companyId' | 'consumerId' | 'categoryId'> &
    Partial<typeof ticket.$inferInsert>,
): typeof ticket.$inferInsert {
  const ts = timestamps();
  const createdAt = values.createdAt ?? ts.createdAt;
  return {
    id: randomUUID(),
    version: 0,
    type: 'RECLAMACAO',
    problem: 'Cobrado duas vezes pelo mesmo serviço',
    details: 'A fatura de agosto trouxe a mesma cobrança duas vezes.',
    status: 'SUBMITTED',
    trackingCode: generateTrackingCode(),
    ...ts,
    firstResponseDueAt: addCalendarDays(createdAt, DEFAULT_FIRST_RESPONSE_DAYS),
    ...values,
  };
}

export async function insertTicket(
  db: Database,
  values: Parameters<typeof newTicket>[0],
): Promise<Ticket> {
  const [created] = await db.insert(ticket).values(newTicket(values)).returning();
  return created!;
}

export async function insertConversation(
  db: Database,
  companyId: string,
  ticketId: string,
  type: ConversationType,
): Promise<Conversation> {
  const [created] = await db
    .insert(conversation)
    .values({ id: randomUUID(), version: 0, companyId, ticketId, type, openedAt: new Date() })
    .returning();
  return created!;
}

export async function insertMessage(
  db: Database,
  companyId: string,
  conversationId: string,
  authorKind: ActorKind,
  authorId: string | null,
  content = 'Segue o anexo.',
): Promise<Message> {
  const [created] = await db
    .insert(message)
    .values({
      id: randomUUID(),
      version: 0,
      companyId,
      conversationId,
      authorKind,
      authorId,
      content,
      sentAt: new Date(),
    })
    .returning();
  return created!;
}

function filler(length: number): Buffer {
  const content = Buffer.alloc(length);
  for (let index = 0; index < length; index++) {
    content[index] = (index * 31) & 0xff;
  }
  return content;
}

/** A PNG signature followed by filler: enough for recognition, which is all that is checked. */
export function png(length: number): Buffer {
  const content = filler(length);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(
    content,
    0,
    0,
    Math.min(8, length),
  );
  return content;
}

export function pdf(length: number): Buffer {
  const content = filler(length);
  Buffer.from('%PDF-1.7\n', 'ascii').copy(content, 0, 0, Math.min(9, length));
  return content;
}

export function sha256(content: Buffer): string {
  return createHash('sha256').update(content).digest('hex');
}

/** A climate survey cycle with one required score question, written straight to the database. */
export async function insertClimateSurvey(
  db: Database,
  values: { companyId: string; status?: ClimateSurvey['status'] },
): Promise<{ survey: ClimateSurvey; question: ClimateSurveyQuestion }> {
  const status = values.status ?? 'OPEN';
  const now = new Date();
  const [survey] = await db
    .insert(climateSurvey)
    .values({
      id: randomUUID(),
      version: 0,
      companyId: values.companyId,
      title: 'Clima',
      status,
      createdAt: now,
      openedAt: status === 'DRAFT' ? null : now,
      closedAt: status === 'CLOSED' ? now : null,
    })
    .returning();
  const [question] = await db
    .insert(climateSurveyQuestion)
    .values({
      id: randomUUID(),
      version: 0,
      companyId: values.companyId,
      surveyId: survey!.id,
      position: 1,
      prompt: 'Liderança',
      answerType: 'SCORE',
      required: true,
    })
    .returning();
  return { survey: survey!, question: question! };
}

/** The PostgreSQL constraint a failed query broke, found on the error's cause chain. */
export async function violatedConstraint(query: Promise<unknown>): Promise<string> {
  try {
    await query;
  } catch (error) {
    for (let cause: unknown = error; cause instanceof Error; cause = cause.cause) {
      const constraint = (cause as { constraint?: unknown }).constraint;
      if (typeof constraint === 'string') {
        return constraint;
      }
    }
    throw error;
  }
  throw new Error('The query succeeded');
}
