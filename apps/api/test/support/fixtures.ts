import { createHash, randomUUID } from 'node:crypto';

import type { ActorKind, ConversationType, RoleCode, TicketPriority } from '@residencia/contracts';
import { eq } from 'drizzle-orm';

import type { Database } from '../../src/db';
import { generateAccessKey, hashVerifier } from '../../src/modules/auth/access-key';
import { generateTrackingCode } from '../../src/modules/tickets/tracking-code';
import {
  type Category,
  type Consumer,
  type Conversation,
  type Employee,
  type Message,
  type Sector,
  type Ticket,
  category,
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

export async function insertSector(db: Database, name: string): Promise<Sector> {
  const [created] = await db
    .insert(sector)
    .values({ id: randomUUID(), version: 0, name, enabled: true, ...timestamps() })
    .returning();
  return created!;
}

export async function insertCategory(
  db: Database,
  name: string,
  defaults: { sectorId?: string; priority?: TicketPriority } = {},
): Promise<Category> {
  const [created] = await db
    .insert(category)
    .values({
      id: randomUUID(),
      version: 0,
      name,
      defaultSectorId: defaults.sectorId ?? null,
      defaultPriority: defaults.priority ?? null,
      enabled: true,
      ...timestamps(),
    })
    .returning();
  return created!;
}

export async function insertAnonymousConsumer(db: Database): Promise<Consumer> {
  const [created] = await db
    .insert(consumer)
    .values({
      id: randomUUID(),
      version: 0,
      keySelector: generateAccessKey().selector,
      keyVerifierHash: hashVerifier(generateAccessKey().verifier),
      enabled: true,
      ...timestamps(),
    })
    .returning();
  return created!;
}

export async function insertEmployee(
  db: Database,
  values: { cpf: string; code: RoleCode; sectorId?: string | null; name?: string },
): Promise<Employee> {
  const [seeded] = await db.select().from(role).where(eq(role.code, values.code));
  const [created] = await db
    .insert(employee)
    .values({
      id: randomUUID(),
      version: 0,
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

/** A chamado's insert values, as intake would file it; tests override what they need. */
export function newTicket(
  values: Pick<typeof ticket.$inferInsert, 'consumerId' | 'categoryId'> &
    Partial<typeof ticket.$inferInsert>,
): typeof ticket.$inferInsert {
  return {
    id: randomUUID(),
    version: 0,
    type: 'RECLAMACAO',
    problem: 'Cobrado duas vezes pelo mesmo serviço',
    details: 'A fatura de agosto trouxe a mesma cobrança duas vezes.',
    status: 'SUBMITTED',
    trackingCode: generateTrackingCode(),
    ...timestamps(),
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
  ticketId: string,
  type: ConversationType,
): Promise<Conversation> {
  const [created] = await db
    .insert(conversation)
    .values({ id: randomUUID(), version: 0, ticketId, type, openedAt: new Date() })
    .returning();
  return created!;
}

export async function insertMessage(
  db: Database,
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
