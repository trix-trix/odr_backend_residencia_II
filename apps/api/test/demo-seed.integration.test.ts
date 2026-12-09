import type { DashboardResponse, TicketPage } from '@residencia/contracts';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  DEMO_COMPANY,
  DEMO_CONSUMER,
  DEMO_STAFF,
  DEMO_STAFF_PASSWORD,
  DEMO_TRACKING_CODES,
  seedDemo,
  seedDemoShowcase,
} from '../src/db/demo-data';
import {
  agreement,
  agreementAcceptance,
  category,
  company,
  companyBranding,
  consumer,
  conversation,
  employee,
  mediation,
  message,
  notification,
  satisfactionSurvey,
  sector,
  ticket,
  ticketEvent,
} from '../src/db/schema';
import { hashPassword, verifyPassword } from '../src/modules/auth/password';
import { seedRoles } from '../src/modules/companies/companies';
import { type Harness, startHarness } from './support/harness';

describe('demo seed', () => {
  let harness: Harness;
  beforeAll(async () => {
    harness = await startHarness();
  });
  beforeEach(async () => {
    await harness.reset();
  });
  afterAll(async () => {
    await harness.close();
  });

  const counts = async () => ({
    companies: await harness.db.$count(company, eq(company.slug, DEMO_COMPANY.slug)),
    sectors: await harness.db.$count(sector),
    categories: await harness.db.$count(category),
    employees: await harness.db.$count(employee),
  });

  const showcaseCounts = async () => ({
    branding: await harness.db.$count(companyBranding),
    consumers: await harness.db.$count(consumer),
    tickets: await harness.db.$count(ticket),
    events: await harness.db.$count(ticketEvent),
    conversations: await harness.db.$count(conversation),
    messages: await harness.db.$count(message),
    mediations: await harness.db.$count(mediation),
    agreements: await harness.db.$count(agreement),
    acceptances: await harness.db.$count(agreementAcceptance),
    notifications: await harness.db.$count(notification),
    surveys: await harness.db.$count(satisfactionSurvey),
  });

  it('creates the company, sectors, categories and staff once, however often it runs', async () => {
    const first = await seedDemo(harness.db);
    expect(first).toMatchObject({
      companyCreated: true,
      sectorsCreated: 2,
      categoriesCreated: 5,
      staffCreated: 4,
    });
    const before = await counts();
    expect(before).toStrictEqual({ companies: 1, sectors: 2, categories: 5, employees: 4 });

    const second = await seedDemo(harness.db);
    expect(second).toMatchObject({
      companyCreated: false,
      sectorsCreated: 0,
      categoriesCreated: 0,
      staffCreated: 0,
    });
    expect(await counts()).toStrictEqual(before);
    expect(second.staff.map((member) => member.roleName)).toStrictEqual([
      'Administrador',
      'Gerente',
      'Mediador',
      'Mediador',
    ]);
  });

  it('adds what is missing to a company made by hand and changes nothing it already has', async () => {
    const created = await harness.db
      .insert(company)
      .values({
        id: crypto.randomUUID(),
        version: 0,
        slug: DEMO_COMPANY.slug,
        legalName: 'Feita à mão',
        tradeName: 'Feita à mão',
        cpfCnpj: DEMO_COMPANY.cpfCnpj,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();
    await seedRoles(harness.db, created[0]!.id);
    await harness.db.insert(sector).values({
      id: crypto.randomUUID(),
      version: 0,
      companyId: created[0]!.id,
      name: 'Atendimento',
      description: 'Descrição do usuário',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await seedDemo(harness.db);

    expect(result).toMatchObject({ companyCreated: false, sectorsCreated: 1, staffCreated: 4 });
    const [kept] = await harness.db
      .select()
      .from(company)
      .where(eq(company.slug, DEMO_COMPANY.slug));
    expect(kept).toMatchObject({ tradeName: 'Feita à mão', version: 0 });
    const [mine] = await harness.db.select().from(sector).where(eq(sector.name, 'Atendimento'));
    expect(mine).toMatchObject({ description: 'Descrição do usuário', version: 0 });
  });

  it('seeds staff who can sign in with their CPF and the demo password', async () => {
    await seedDemo(harness.db);
    const visitor = harness.browser();
    visitor.company = DEMO_COMPANY.slug;
    await visitor.csrf();

    for (const member of DEMO_STAFF) {
      const response = await visitor.post('/api/auth/staff-login', {
        cpf: member.cpf,
        password: DEMO_STAFF_PASSWORD,
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ name: member.name, role: { code: member.code } });
      await visitor.csrf();
    }
  });

  it('gives a demo employee seeded without a password the demo one, and keeps one already set', async () => {
    await seedDemo(harness.db);
    const [admin, manager] = DEMO_STAFF;
    await harness.db
      .update(employee)
      .set({ passwordHash: null })
      .where(eq(employee.cpf, admin!.cpf));
    await harness.db
      .update(employee)
      .set({ passwordHash: await hashPassword('changed-by-the-manager') })
      .where(eq(employee.cpf, manager!.cpf));

    await seedDemo(harness.db);

    const hashOf = async (cpf: string) =>
      (await harness.db.select().from(employee).where(eq(employee.cpf, cpf)))[0]!.passwordHash;
    expect(await verifyPassword(DEMO_STAFF_PASSWORD, await hashOf(admin!.cpf))).toBe(true);
    expect(await verifyPassword('changed-by-the-manager', await hashOf(manager!.cpf))).toBe(true);
  });

  it('seeds the full showcase once and stays strictly idempotent across consecutive runs', async () => {
    await seedDemo(harness.db);
    const first = await seedDemoShowcase(harness.db);
    expect(first).toMatchObject({
      brandingCreated: true,
      consumersCreated: 2,
      ticketsCreated: DEMO_TRACKING_CODES.length,
      consumer: {
        name: DEMO_CONSUMER.name,
        email: DEMO_CONSUMER.email,
        password: DEMO_CONSUMER.password,
        existing: false,
      },
    });

    const afterFirst = await showcaseCounts();
    expect(afterFirst.branding).toBe(1);
    expect(afterFirst.consumers).toBe(2);
    expect(afterFirst.tickets).toBe(8);
    expect(afterFirst.events).toBeGreaterThanOrEqual(30);
    expect(afterFirst.conversations).toBeGreaterThanOrEqual(8);
    expect(afterFirst.messages).toBeGreaterThanOrEqual(12);
    expect(afterFirst.mediations).toBe(3);
    expect(afterFirst.agreements).toBe(2);
    expect(afterFirst.acceptances).toBe(4);
    expect(afterFirst.notifications).toBeGreaterThanOrEqual(8);
    expect(afterFirst.surveys).toBe(3);

    const seededTickets = await harness.db
      .select({
        trackingCode: ticket.trackingCode,
        status: ticket.status,
        type: ticket.type,
      })
      .from(ticket);
    expect(seededTickets.map((row) => row.trackingCode).sort()).toStrictEqual([
      ...DEMO_TRACKING_CODES,
    ]);
    expect(new Set(seededTickets.map((row) => row.status))).toStrictEqual(
      new Set([
        'SUBMITTED',
        'ROUTED',
        'IN_SERVICE',
        'IN_NEGOTIATION',
        'IN_MEDIATION',
        'RESOLVED',
        'CLOSED',
      ]),
    );
    expect(new Set(seededTickets.map((row) => row.type))).toStrictEqual(
      new Set(['RECLAMACAO', 'DENUNCIA']),
    );

    const second = await seedDemoShowcase(harness.db);
    expect(second).toMatchObject({
      brandingCreated: false,
      consumersCreated: 0,
      ticketsCreated: 0,
      consumer: {
        email: DEMO_CONSUMER.email,
        existing: true,
      },
    });
    expect(await showcaseCounts()).toStrictEqual(afterFirst);

    // Reconciles missing child histories when showcase tickets already exist.
    const [closedTicket] = await harness.db
      .select({ id: ticket.id })
      .from(ticket)
      .where(eq(ticket.trackingCode, 'DEMO-0006'));
    expect(closedTicket).toBeDefined();
    const agreementIds = (
      await harness.db
        .select({ id: agreement.id })
        .from(agreement)
        .where(eq(agreement.ticketId, closedTicket!.id))
    ).map((row) => row.id);
    const conversationIds = (
      await harness.db
        .select({ id: conversation.id })
        .from(conversation)
        .where(eq(conversation.ticketId, closedTicket!.id))
    ).map((row) => row.id);
    await harness.db.delete(notification).where(eq(notification.ticketId, closedTicket!.id));
    await harness.db
      .delete(satisfactionSurvey)
      .where(eq(satisfactionSurvey.ticketId, closedTicket!.id));
    if (agreementIds.length > 0) {
      await harness.db
        .delete(agreementAcceptance)
        .where(inArray(agreementAcceptance.agreementId, agreementIds));
    }
    await harness.db.delete(agreement).where(eq(agreement.ticketId, closedTicket!.id));
    await harness.db.delete(mediation).where(eq(mediation.ticketId, closedTicket!.id));
    if (conversationIds.length > 0) {
      await harness.db.delete(message).where(inArray(message.conversationId, conversationIds));
    }
    await harness.db.delete(conversation).where(eq(conversation.ticketId, closedTicket!.id));
    await harness.db.delete(ticketEvent).where(eq(ticketEvent.ticketId, closedTicket!.id));
    const midCounts = await showcaseCounts();
    expect(midCounts.tickets).toBe(8);
    expect(midCounts.mediations).toBe(2);
    expect(midCounts.surveys).toBe(2);
    expect(midCounts.events).toBeLessThan(afterFirst.events);

    const repaired = await seedDemoShowcase(harness.db);
    expect(repaired.ticketsCreated).toBe(0);
    expect(await showcaseCounts()).toStrictEqual(afterFirst);
  });

  it('seeds an identified consumer who authenticates via POST /api/auth/login and populates analytics', async () => {
    await seedDemoShowcase(harness.db);

    const consumerBrowser = harness.browser();
    consumerBrowser.company = DEMO_COMPANY.slug;
    await consumerBrowser.csrf();
    const login = await consumerBrowser.post('/api/auth/login', {
      email: DEMO_CONSUMER.email,
      password: DEMO_CONSUMER.password,
    });
    expect(login.statusCode).toBe(200);
    expect(login.json()).toMatchObject({
      kind: 'CONSUMER',
      anonymous: false,
      name: DEMO_CONSUMER.name,
      email: DEMO_CONSUMER.email,
    });

    const ownTickets = await consumerBrowser.get('/api/tickets');
    expect(ownTickets.statusCode).toBe(200);
    expect(ownTickets.json<TicketPage>().pagination.total).toBe(6);

    const brandingRes = await consumerBrowser.get('/api/company/branding');
    expect(brandingRes.statusCode).toBe(200);
    expect(brandingRes.json()).toMatchObject({
      slug: DEMO_COMPANY.slug,
      primaryColor: null,
      secondaryColor: null,
    });

    const adminBrowser = harness.browser();
    adminBrowser.company = DEMO_COMPANY.slug;
    await adminBrowser.csrf();
    const staffLogin = await adminBrowser.post('/api/auth/staff-login', {
      cpf: DEMO_STAFF[0]!.cpf,
      password: DEMO_STAFF_PASSWORD,
    });
    expect(staffLogin.statusCode).toBe(200);

    const dashboard = await adminBrowser.get('/api/reports/dashboard');
    expect(dashboard.statusCode).toBe(200);
    const data = dashboard.json<DashboardResponse>();
    expect(data.total).toBe(8);
    expect(data.avgResponseTimeSeconds).toBeGreaterThan(0);
    expect(data.agreementRate).toBeGreaterThan(0);
    expect(data.satisfaction.responses).toBe(2);
    expect(data.satisfaction.average).toBe(4.5);
  });
});
