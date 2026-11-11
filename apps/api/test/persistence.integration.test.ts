import { randomUUID } from 'node:crypto';

import { RoleCode } from '@residencia/contracts';
import { and, asc, desc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { connectDatabase } from '../src/db';
import { SEEDED_ROLES, seededMask } from '../src/modules/permissions/permissions';
import { isTrackingCode } from '../src/modules/tickets/tracking-code';
import {
  type Category,
  type Company,
  type Consumer,
  type Sector,
  attachment,
  category,
  conversation,
  message,
  role,
  ticket,
  ticketEvent,
} from '../src/db/schema';
import {
  insertAnonymousConsumer,
  insertCategory,
  insertCompany,
  insertConversation,
  insertEmployee,
  insertMessage,
  insertSector,
  insertTicket,
  newTicket,
  violatedConstraint,
} from './support/fixtures';
import { TEST_DATABASE_URL } from './support/environment';
import { clearDatabase } from './support/harness';

/**
 * The chamado schema against real PostgreSQL, because the rules that matter
 * here are database constraints rather than code: an assertion in TypeScript
 * that an attachment has one owner proves nothing about the column that has to
 * hold the line.
 */
describe('persistence', () => {
  let database: ReturnType<typeof connectDatabase>;
  let owner: Company;
  let consumer: Consumer;
  let sector: Sector;
  let defaults: Category;

  const db = () => database.db;
  const file = () =>
    insertTicket(db(), { companyId: owner.id, consumerId: consumer.id, categoryId: defaults.id });

  function event(
    ticketId: string,
    kind: typeof ticketEvent.$inferInsert.kind,
    actorKind: typeof ticketEvent.$inferInsert.actorKind,
    actorId: string | null,
    occurredAt = new Date(),
  ) {
    return {
      id: randomUUID(),
      version: 0,
      companyId: owner.id,
      ticketId,
      kind,
      actorKind,
      actorId,
      occurredAt,
    };
  }

  function attachmentRow(ticketId: string | null, messageId: string | null, filename: string) {
    return {
      id: randomUUID(),
      version: 0,
      companyId: owner.id,
      ticketId,
      messageId,
      status: 'READY' as const,
      storageKey: `companies/${owner.id}/tickets/${randomUUID()}`,
      filename,
      contentType: 'application/octet-stream',
      sizeBytes: 2048,
      sha256: 'a'.repeat(64),
      uploadedByKind: 'CONSUMER' as const,
      uploadedById: consumer.id,
      uploadedAt: new Date(),
    };
  }

  beforeAll(() => {
    database = connectDatabase(TEST_DATABASE_URL);
  });

  beforeEach(async () => {
    await clearDatabase(db());
    owner = await insertCompany(db());
    sector = await insertSector(db(), owner.id, 'Atendimento ao consumidor');
    defaults = await insertCategory(db(), owner.id, 'Cobrança indevida', {
      sectorId: sector.id,
      priority: 'HIGH',
    });
    consumer = await insertAnonymousConsumer(db(), owner.id);
  });

  afterAll(async () => {
    await clearDatabase(db());
    await database.close();
  });

  it('gives a company exactly the three staff roles, with the masks the domain declares', async () => {
    const seeded = await db().select().from(role).where(eq(role.companyId, owner.id));

    expect(seeded.map((row) => row.code).sort()).toStrictEqual([...RoleCode.options].sort());
    for (const row of seeded) {
      const code = row.code!;
      expect(row.permissionMask, code).toBe(seededMask(code));
      expect(row.scope, code).toBe(SEEDED_ROLES[code].scope);
      expect(row.name, code).toBe(SEEDED_ROLES[code].name);
      expect(row.systemRole, code).toBe(true);
    }
  });

  it('round-trips a filed chamado with everything intake collected', async () => {
    const filed = await file();

    const [found] = await db().select().from(ticket).where(eq(ticket.id, filed.id));
    expect(found).toMatchObject({
      type: 'RECLAMACAO',
      categoryId: defaults.id,
      problem: 'Cobrado duas vezes pelo mesmo serviço',
      status: 'SUBMITTED',
      consumerId: consumer.id,
      sectorId: null,
      assigneeId: null,
      version: 0,
    });
    expect(found!.details).toContain('fatura');
    expect(isTrackingCode(found!.trackingCode)).toBe(true);
  });

  it('carries the sector and priority staff apply to an arriving chamado, applying neither itself', async () => {
    expect(defaults.defaultSectorId).toBe(sector.id);
    expect(defaults.defaultPriority).toBe('HIGH');

    const filed = await file();
    expect(filed.sectorId).toBeNull();
    expect(filed.priority).toBeNull();

    const [routed] = await db()
      .update(ticket)
      .set({
        sectorId: defaults.defaultSectorId,
        priority: defaults.defaultPriority,
        status: 'ROUTED',
      })
      .where(eq(ticket.id, filed.id))
      .returning();
    expect(routed).toMatchObject({ sectorId: sector.id, priority: 'HIGH', status: 'ROUTED' });
  });

  it('reads the andamento back in the order it happened', async () => {
    const filed = await file();
    const mediator = await insertEmployee(db(), {
      companyId: owner.id,
      cpf: '52998224725',
      code: 'MEDIATOR',
      sectorId: sector.id,
    });
    const start = Date.now() - 3 * 3_600_000;

    // Inserted out of order: the index, not insertion, gives the order.
    await db()
      .insert(ticketEvent)
      .values([
        event(filed.id, 'ASSIGNED', 'EMPLOYEE', mediator.id, new Date(start + 2 * 3_600_000)),
        event(filed.id, 'SUBMITTED', 'CONSUMER', consumer.id, new Date(start)),
        event(filed.id, 'ROUTED', 'SYSTEM', null, new Date(start + 3_600_000)),
      ]);

    const andamento = await db()
      .select()
      .from(ticketEvent)
      .where(eq(ticketEvent.ticketId, filed.id))
      .orderBy(asc(ticketEvent.occurredAt));
    expect(andamento.map((entry) => entry.kind)).toStrictEqual(['SUBMITTED', 'ROUTED', 'ASSIGNED']);
    expect(andamento[1]!.actorId).toBeNull();
    expect(andamento[2]!.actorId).toBe(mediator.id);
  });

  it('makes an event that claims an actor name one, and the system name none', async () => {
    const filed = await file();

    expect(
      await violatedConstraint(
        db()
          .insert(ticketEvent)
          .values(event(filed.id, 'REPLIED', 'CONSUMER', null)),
      ),
    ).toBe('ticket_event_actor_id_matches_kind');
    expect(
      await violatedConstraint(
        db()
          .insert(ticketEvent)
          .values(event(filed.id, 'ROUTED', 'SYSTEM', consumer.id)),
      ),
    ).toBe('ticket_event_actor_id_matches_kind');
  });

  it('keeps mediation in its own thread so what was said there stays separable', async () => {
    const filed = await file();
    const mediator = await insertEmployee(db(), {
      companyId: owner.id,
      cpf: '52998224725',
      code: 'MEDIATOR',
      sectorId: sector.id,
    });
    const attendance = await insertConversation(db(), owner.id, filed.id, 'ATTENDANCE');
    const mediation = await insertConversation(db(), owner.id, filed.id, 'MEDIATION');

    await insertMessage(
      db(),
      owner.id,
      attendance.id,
      'CONSUMER',
      consumer.id,
      'Ainda não recebi retorno.',
    );
    await insertMessage(
      db(),
      owner.id,
      mediation.id,
      'EMPLOYEE',
      mediator.id,
      'Proposta registrada na mediação.',
    );

    expect(await db().$count(conversation, eq(conversation.ticketId, filed.id))).toBe(2);
    expect(await db().$count(message, eq(message.conversationId, attendance.id))).toBe(1);
    const thread = await db()
      .select()
      .from(message)
      .where(eq(message.conversationId, attendance.id))
      .orderBy(asc(message.sentAt));
    expect(thread.map((sent) => sent.content)).toStrictEqual(['Ainda não recebi retorno.']);

    const [found] = await db()
      .select()
      .from(conversation)
      .where(and(eq(conversation.ticketId, filed.id), eq(conversation.type, 'MEDIATION')));
    expect(found!.id).toBe(mediation.id);
  });

  it('holds no two threads of the same kind on one chamado', async () => {
    const filed = await file();
    await insertConversation(db(), owner.id, filed.id, 'ATTENDANCE');

    expect(
      await violatedConstraint(insertConversation(db(), owner.id, filed.id, 'ATTENDANCE')),
    ).toBe('conversation_ticket_type_unique');
  });

  it('files media against the chamado or a message, never both and never neither', async () => {
    const filed = await file();
    const thread = await insertConversation(db(), owner.id, filed.id, 'ATTENDANCE');
    const reply = await insertMessage(
      db(),
      owner.id,
      thread.id,
      'CONSUMER',
      consumer.id,
      'Segue a fatura.',
    );

    await db()
      .insert(attachment)
      .values(attachmentRow(filed.id, null, 'fatura.pdf'));
    await db()
      .insert(attachment)
      .values(attachmentRow(null, reply.id, 'print.png'));

    const onTicket = await db().select().from(attachment).where(eq(attachment.ticketId, filed.id));
    expect(onTicket.map((row) => row.filename)).toStrictEqual(['fatura.pdf']);
    const onMessage = await db()
      .select()
      .from(attachment)
      .where(eq(attachment.messageId, reply.id));
    expect(onMessage.map((row) => row.filename)).toStrictEqual(['print.png']);

    expect(
      await violatedConstraint(
        db()
          .insert(attachment)
          .values(attachmentRow(null, null, 'nowhere.pdf')),
      ),
    ).toBe('attachment_has_exactly_one_owner');
    expect(
      await violatedConstraint(
        db()
          .insert(attachment)
          .values(attachmentRow(filed.id, reply.id, 'twice.pdf')),
      ),
    ).toBe('attachment_has_exactly_one_owner');
  });

  it('makes a pending upload carry its expiry, and only a pending one', async () => {
    const filed = await file();

    expect(
      await violatedConstraint(
        db()
          .insert(attachment)
          .values({ ...attachmentRow(filed.id, null, 'a.pdf'), status: 'PENDING' }),
      ),
    ).toBe('attachment_pending_expires');
    expect(
      await violatedConstraint(
        db()
          .insert(attachment)
          .values({ ...attachmentRow(filed.id, null, 'b.pdf'), uploadExpiresAt: new Date() }),
      ),
    ).toBe('attachment_pending_expires');
  });

  it('makes a closed chamado say when it closed', async () => {
    const filed = await file();

    expect(
      await violatedConstraint(
        db().update(ticket).set({ status: 'CLOSED' }).where(eq(ticket.id, filed.id)),
      ),
    ).toBe('ticket_closed_has_timestamp');
  });

  it('records the route a resolved chamado took', async () => {
    const filed = await file();
    const resolved = new Date();

    const [closed] = await db()
      .update(ticket)
      .set({
        resolutionPath: 'MEDIATION',
        resolution: 'Acordo formalizado: reembolso em 5 dias úteis.',
        status: 'CLOSED',
        resolvedAt: resolved,
        closedAt: new Date(resolved.getTime() + 3_600_000),
      })
      .where(eq(ticket.id, filed.id))
      .returning();
    expect(closed).toMatchObject({ resolutionPath: 'MEDIATION', status: 'CLOSED' });
    expect(closed!.resolution).toMatch(/^Acordo formalizado/);

    expect(
      await violatedConstraint(
        db()
          .update(ticket)
          .set({ resolvedAt: new Date(resolved.getTime() + 7_200_000) })
          .where(eq(ticket.id, filed.id)),
      ),
    ).toBe('ticket_resolved_before_closed');
  });

  it('lets no two chamados share a tracking code', async () => {
    const first = await file();

    expect(
      await violatedConstraint(
        db()
          .insert(ticket)
          .values(
            newTicket({
              companyId: owner.id,
              consumerId: consumer.id,
              categoryId: defaults.id,
              trackingCode: first.trackingCode,
            }),
          ),
      ),
    ).toBe('ticket_tracking_code_unique');
  });

  it('finds a chamado by tracking code and lists it for its consumer, assignee and sector', async () => {
    const mediator = await insertEmployee(db(), {
      companyId: owner.id,
      cpf: '52998224725',
      code: 'MEDIATOR',
      sectorId: sector.id,
    });
    const filed = await insertTicket(db(), {
      companyId: owner.id,
      consumerId: consumer.id,
      categoryId: defaults.id,
      assigneeId: mediator.id,
      sectorId: sector.id,
      status: 'IN_SERVICE',
    });
    const ids = (rows: { id: string }[]) => rows.map((row) => row.id);

    expect(
      ids(await db().select().from(ticket).where(eq(ticket.trackingCode, filed.trackingCode))),
    ).toStrictEqual([filed.id]);
    expect(await db().$count(ticket, eq(ticket.trackingCode, 'ZZZZ-ZZZZ-ZZZZ'))).toBe(0);
    expect(
      ids(
        await db()
          .select()
          .from(ticket)
          .where(eq(ticket.consumerId, consumer.id))
          .orderBy(desc(ticket.createdAt)),
      ),
    ).toStrictEqual([filed.id]);
    expect(
      ids(await db().select().from(ticket).where(eq(ticket.assigneeId, mediator.id))),
    ).toStrictEqual([filed.id]);
    expect(
      ids(
        await db()
          .select()
          .from(ticket)
          .where(and(eq(ticket.sectorId, sector.id), eq(ticket.status, 'IN_SERVICE'))),
      ),
    ).toStrictEqual([filed.id]);
  });

  it('refuses a chamado filed under a category that does not exist', async () => {
    expect(
      await violatedConstraint(
        db()
          .insert(ticket)
          .values(
            newTicket({ companyId: owner.id, consumerId: consumer.id, categoryId: randomUUID() }),
          ),
      ),
    ).toBe('ticket_category_fk');
  });

  it('refuses values outside the shared enums', async () => {
    const filed = await file();

    expect(
      await violatedConstraint(
        db()
          .update(ticket)
          .set({ status: 'REOPENED' as never })
          .where(eq(ticket.id, filed.id)),
      ),
    ).toBe('ticket_status_valid');
    expect(
      await violatedConstraint(
        db()
          .update(category)
          .set({ defaultPriority: 'URGENT' as never })
          .where(eq(category.id, defaults.id)),
      ),
    ).toBe('category_default_priority_valid');
  });
});
