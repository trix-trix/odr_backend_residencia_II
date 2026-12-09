import { randomUUID } from 'node:crypto';

import {
  NotificationPage,
  type Permission,
  TicketEventList,
  TicketPage,
} from '@residencia/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { withCompany } from '../src/db';
import {
  type Category,
  type Employee,
  consumer,
  notification,
  ticket,
  ticketEvent,
} from '../src/db/schema';
import { type Account, consumerAccount, staffAccount } from '../src/modules/auth/account';
import { canReadTicket, readableTicketsCondition } from '../src/modules/tickets/access';
import {
  insertAnonymousConsumer,
  insertCategory,
  insertEmployee,
  insertSector,
  insertTicket,
  violatedConstraint,
} from './support/fixtures';
import { Browser, type Harness, startHarness } from './support/harness';

describe('who sees which chamados', () => {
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

  /** Two sectors, two consumers (one anonymous), staff of every seeded cargo and five chamados. */
  async function world() {
    const companyId = harness.company.id;
    const db = harness.db;
    const sectorA = await insertSector(db, companyId, 'A');
    const sectorB = await insertSector(db, companyId, 'B');
    const selected = await insertCategory(db, companyId, 'Atendimento');
    const anonymous = await insertAnonymousConsumer(db, companyId);
    const [named] = await db
      .insert(consumer)
      .values({
        id: randomUUID(),
        version: 0,
        companyId,
        name: 'Ana Consumidora',
        email: 'ana@example.com',
        passwordHash: 'not-a-real-hash',
        enabled: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();
    const identified = named!;
    const staff = (code: 'MEDIATOR' | 'MANAGER' | 'ADMIN', cpf: string, sectorId?: string) =>
      insertEmployee(db, {
        companyId,
        cpf,
        code,
        sectorId: sectorId ?? null,
        name: `${code} ${cpf}`,
      });
    const mediatorA = await staff('MEDIATOR', '10000000001', sectorA.id);
    const mediatorB = await staff('MEDIATOR', '10000000002', sectorB.id);
    const managerA = await staff('MANAGER', '10000000003', sectorA.id);
    const admin = await staff('ADMIN', '10000000004');
    const file = (values: Partial<typeof ticket.$inferInsert> & { consumerId: string }) =>
      insertTicket(db, { companyId, categoryId: selected.id, ...values });
    const tickets = {
      t1: await file({ consumerId: anonymous.id, sectorId: sectorA.id, assigneeId: mediatorA.id }),
      t2: await file({ consumerId: anonymous.id, sectorId: sectorA.id }),
      t3: await file({ consumerId: identified.id, sectorId: sectorB.id, assigneeId: mediatorB.id }),
      t4: await file({ consumerId: identified.id }),
      // Assigned across sectors: the assignee reads it, the other sector's manager does not.
      t5: await file({ consumerId: identified.id, sectorId: sectorB.id, assigneeId: mediatorA.id }),
    };
    return {
      sectorA,
      sectorB,
      anonymous,
      identified,
      mediatorA,
      mediatorB,
      managerA,
      admin,
      tickets,
    };
  }

  async function accountOfEmployee(employee: Employee): Promise<Account> {
    const found = await harness.db.query.role.findFirst({
      where: (r, { eq: equals }) => equals(r.id, employee.roleId),
    });
    return staffAccount(employee, found!);
  }

  const staffLike = (overrides: {
    permissions: Permission[];
    scope: 'SELF' | 'SECTOR' | 'FILIAL' | 'INSTALLATION';
    sectorId: string | null;
  }): Account => ({
    kind: 'EMPLOYEE',
    id: randomUUID(),
    companyId: harness.company.id,
    name: 'Synthetic',
    roleId: randomUUID(),
    roleCode: null,
    roleName: 'Custom',
    sessionGeneration: 0,
    ...overrides,
  });

  async function ids(sqlSide: Account) {
    return withCompany(harness.db, harness.company.id, async (tx) => {
      const all = await tx.select().from(ticket);
      const viaSql = await tx.select().from(ticket).where(readableTicketsCondition(sqlSide));
      return {
        viaJs: all
          .filter((row) => canReadTicket(sqlSide, row))
          .map((row) => row.id)
          .sort(),
        viaSql: viaSql.map((row) => row.id).sort(),
      };
    });
  }

  it('reads the same rows in SQL as canReadTicket does, for every kind of account and scope', async () => {
    const w = await world();
    const sorted = (...rows: { id: string }[]) => rows.map((row) => row.id).sort();
    const t = w.tickets;
    const cases: [string, Account, string[]][] = [
      ['anonymous consumer', consumerAccount(w.anonymous), sorted(t.t1, t.t2)],
      ['identified consumer', consumerAccount(w.identified), sorted(t.t3, t.t4, t.t5)],
      ['mediator (assigned only)', await accountOfEmployee(w.mediatorA), sorted(t.t1, t.t5)],
      [
        'manager of sector A (view all, SECTOR)',
        await accountOfEmployee(w.managerA),
        sorted(t.t1, t.t2),
      ],
      [
        'administrator (INSTALLATION)',
        await accountOfEmployee(w.admin),
        sorted(...Object.values(t)),
      ],
      [
        'view all at FILIAL acts as SECTOR',
        staffLike({ permissions: ['TICKET_VIEW_ALL'], scope: 'FILIAL', sectorId: w.sectorB.id }),
        sorted(t.t3, t.t5),
      ],
      [
        'view all at SECTOR without a sector',
        staffLike({ permissions: ['TICKET_VIEW_ALL'], scope: 'SECTOR', sectorId: null }),
        [],
      ],
      [
        'view all at SELF',
        staffLike({ permissions: ['TICKET_VIEW_ALL'], scope: 'SELF', sectorId: w.sectorA.id }),
        [],
      ],
      [
        'view all at INSTALLATION without being assigned',
        staffLike({ permissions: ['TICKET_VIEW_ALL'], scope: 'INSTALLATION', sectorId: null }),
        sorted(...Object.values(t)),
      ],
      [
        'no ticket permission at INSTALLATION',
        staffLike({ permissions: ['STAFF_VIEW'], scope: 'INSTALLATION', sectorId: null }),
        [],
      ],
    ];
    for (const [label, account, expected] of cases) {
      const { viaJs, viaSql } = await ids(account);
      expect(viaJs, `${label}: canReadTicket`).toEqual(expected);
      expect(viaSql, `${label}: SQL`).toEqual(expected);
    }
  });

  it('keeps DENUNCIA confidential from staff without DENUNCIATION_VIEW in both JS and SQL', async () => {
    const w = await world();
    const complianceCategory = await insertCategory(harness.db, harness.company.id, 'Compliance');
    const denA = await insertTicket(harness.db, {
      companyId: harness.company.id,
      categoryId: complianceCategory.id,
      consumerId: w.identified.id,
      type: 'DENUNCIA',
      sectorId: w.sectorA.id,
    });
    const denUnrouted = await insertTicket(harness.db, {
      companyId: harness.company.id,
      categoryId: complianceCategory.id,
      consumerId: w.anonymous.id,
      type: 'DENUNCIA',
      sectorId: null,
    });
    const denAssigned = await insertTicket(harness.db, {
      companyId: harness.company.id,
      categoryId: complianceCategory.id,
      consumerId: w.identified.id,
      type: 'DENUNCIA',
      sectorId: w.sectorA.id,
      assigneeId: w.mediatorA.id,
    });

    const sorted = (...rows: { id: string }[]) => rows.map((row) => row.id).sort();
    const t = w.tickets;
    const cases: [string, Account, string[]][] = [
      [
        'consumer sees own denuncias',
        consumerAccount(w.identified),
        sorted(t.t3, t.t4, t.t5, denA, denAssigned),
      ],
      [
        'manager without DENUNCIATION_VIEW sees only RECLAMACAO in sector',
        await accountOfEmployee(w.managerA),
        sorted(t.t1, t.t2),
      ],
      [
        'assigned mediator sees assigned DENUNCIA',
        await accountOfEmployee(w.mediatorA),
        sorted(t.t1, t.t5, denAssigned),
      ],
      [
        'compliance manager (SECTOR + DENUNCIATION_VIEW) sees sector DENUNCIA and RECLAMACAO',
        staffLike({
          permissions: ['TICKET_VIEW_ALL', 'DENUNCIATION_VIEW'],
          scope: 'SECTOR',
          sectorId: w.sectorA.id,
        }),
        sorted(t.t1, t.t2, denA, denAssigned),
      ],
      [
        'INSTALLATION TICKET_VIEW_ALL without DENUNCIATION_VIEW sees no DENUNCIA',
        staffLike({
          permissions: ['TICKET_VIEW_ALL'],
          scope: 'INSTALLATION',
          sectorId: null,
        }),
        sorted(t.t1, t.t2, t.t3, t.t4, t.t5),
      ],
      [
        'admin sees all RECLAMACAO and DENUNCIA including unrouted',
        await accountOfEmployee(w.admin),
        sorted(t.t1, t.t2, t.t3, t.t4, t.t5, denA, denUnrouted, denAssigned),
      ],
    ];
    for (const [label, account, expected] of cases) {
      const { viaJs, viaSql } = await ids(account);
      expect(viaJs, `${label}: canReadTicket`).toEqual(expected);
      expect(viaSql, `${label}: SQL`).toEqual(expected);
    }

    // HTTP layer: manager without DENUNCIATION_VIEW gets 404 on DENUNCIA and zero in list.
    const manager = await staffBrowser(w.managerA);
    expect((await manager.get(`/api/tickets/${denA.id}`)).statusCode).toBe(404);
    expect((await manager.get(`/api/tickets/${denA.id}/events`)).statusCode).toBe(404);
    const managerList = TicketPage.parse((await manager.get('/api/tickets')).json());
    expect(managerList.data.every((row) => row.type !== 'DENUNCIA')).toBe(true);
    expect(managerList.pagination.total).toBe(2);
  });

  async function staffBrowser(employee: Employee) {
    const browser = new Browser(harness.app, harness.company.slug);
    expect((await browser.get(`/__test/sign-in/employee/${employee.id}`)).statusCode).toBe(204);
    return browser;
  }

  it('lists, shows and gives the history of only what the staff member may read', async () => {
    const w = await world();
    const t = w.tickets;
    const sorted = (...rows: { id: string }[]) => rows.map((row) => row.id).sort();
    const listed = async (browser: Browser, query = '') => {
      const response = await browser.get(`/api/tickets${query}`);
      expect(response.statusCode, response.body).toBe(200);
      return TicketPage.parse(response.json());
    };
    const cases: [Employee, string[], string[]][] = [
      [w.mediatorA, sorted(t.t1, t.t5), sorted(t.t2, t.t3, t.t4)],
      [w.mediatorB, sorted(t.t3), sorted(t.t1, t.t2, t.t4, t.t5)],
      [w.managerA, sorted(t.t1, t.t2), sorted(t.t3, t.t4, t.t5)],
      [w.admin, sorted(...Object.values(t)), []],
    ];
    for (const [employee, readable, hidden] of cases) {
      const browser = await staffBrowser(employee);
      const page = await listed(browser);
      expect(page.data.map((row) => row.id).sort(), employee.name).toEqual(readable);
      expect(page.pagination.total).toBe(readable.length);
      for (const id of readable) {
        expect((await browser.get(`/api/tickets/${id}`)).statusCode).toBe(200);
        expect((await browser.get(`/api/tickets/${id}/events`)).statusCode).toBe(200);
      }
      for (const id of hidden) {
        expect((await browser.get(`/api/tickets/${id}`)).statusCode, employee.name).toBe(404);
        expect((await browser.get(`/api/tickets/${id}/events`)).statusCode).toBe(404);
      }
    }
  });

  it('pages in the database: the total counts every readable row, a page holds its slice', async () => {
    const w = await world();
    const admin = await staffBrowser(w.admin);
    const first = TicketPage.parse((await admin.get('/api/tickets?pageSize=2&page=1')).json());
    const last = TicketPage.parse((await admin.get('/api/tickets?pageSize=2&page=3')).json());
    const beyond = TicketPage.parse((await admin.get('/api/tickets?pageSize=2&page=4')).json());
    expect(first.data).toHaveLength(2);
    expect(last.data).toHaveLength(1);
    expect(beyond.data).toEqual([]);
    for (const page of [first, last, beyond]) {
      expect(page.pagination).toMatchObject({ pageSize: 2, total: 5, totalPages: 3 });
    }
    const mediator = await staffBrowser(w.mediatorA);
    const own = TicketPage.parse((await mediator.get('/api/tickets?pageSize=1&page=2')).json());
    expect(own.data).toHaveLength(1);
    expect(own.pagination).toMatchObject({ total: 2, totalPages: 2 });
  });

  it('names event actors, and hides the name of anonymous consumers and the system', async () => {
    const w = await world();
    const t = w.tickets.t1;
    const at = (seconds: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, seconds));
    const event = (
      seconds: number,
      actorKind: 'CONSUMER' | 'EMPLOYEE' | 'SYSTEM',
      actorId: string | null,
    ) => ({
      id: randomUUID(),
      version: 0,
      companyId: harness.company.id,
      ticketId: t.id,
      kind: 'REPLIED' as const,
      actorKind,
      actorId,
      occurredAt: at(seconds),
    });
    await harness.db
      .insert(ticketEvent)
      .values([
        event(1, 'CONSUMER', w.anonymous.id),
        event(2, 'EMPLOYEE', w.mediatorA.id),
        event(3, 'SYSTEM', null),
        event(4, 'CONSUMER', w.identified.id),
      ]);
    const admin = await staffBrowser(w.admin);
    const events = TicketEventList.parse((await admin.get(`/api/tickets/${t.id}/events`)).json());
    expect(events.map((row) => row.actor)).toEqual([
      { kind: 'CONSUMER', id: w.anonymous.id, name: null },
      { kind: 'EMPLOYEE', id: w.mediatorA.id, name: w.mediatorA.name },
      { kind: 'SYSTEM', id: null, name: null },
      { kind: 'CONSUMER', id: w.identified.id, name: 'Ana Consumidora' },
    ]);
  });

  describe('the list parameters', () => {
    async function filed(problems: string[]) {
      const w = await world();
      await harness.db.delete(ticket);
      const rows: Record<string, typeof ticket.$inferSelect> = {};
      let day = 1;
      for (const problem of problems) {
        const created = new Date(Date.UTC(2026, 0, day));
        rows[problem] = await insertTicket(harness.db, {
          companyId: harness.company.id,
          categoryId: (await harness.db.query.category.findFirst())!.id,
          consumerId: w.anonymous.id,
          problem,
          createdAt: created,
          // Updated in reverse order, so the two sorts disagree.
          updatedAt: new Date(Date.UTC(2026, 5, 30 - day)),
        });
        day += 1;
      }
      return { admin: await staffBrowser(w.admin), rows };
    }
    const problems = async (browser: Browser, query: string) =>
      TicketPage.parse((await browser.get(`/api/tickets?${query}`)).json()).data.map(
        (row) => row.problem,
      );

    it('searches the problem text literally, wildcards and backslashes included', async () => {
      const { admin } = await filed([
        'Cobrança 100% errada',
        'Cobrança 100X errada',
        'a_b',
        'aXb',
        'c\\d',
        'cd',
        'Atraso na ENTREGA',
      ]);
      expect(await problems(admin, `q=${encodeURIComponent('100%')}`)).toEqual([
        'Cobrança 100% errada',
      ]);
      expect(await problems(admin, 'q=a_b')).toEqual(['a_b']);
      expect(await problems(admin, `q=${encodeURIComponent('c\\d')}`)).toEqual(['c\\d']);
      expect(await problems(admin, `q=${encodeURIComponent('%')}`)).toEqual([
        'Cobrança 100% errada',
      ]);
      expect(await problems(admin, 'q=entrega')).toEqual(['Atraso na ENTREGA']);
    });

    it('keeps tickets whose creation falls in the range, ends included', async () => {
      const { admin } = await filed(['one', 'two', 'three', 'four']);
      const range = (from: string, to: string) =>
        problems(
          admin,
          `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&sort=createdAt`,
        );
      expect(await range('2026-01-02T00:00:00.000Z', '2026-01-03T00:00:00.000Z')).toEqual([
        'two',
        'three',
      ]);
      expect(await range('2026-01-02T00:00:01.000Z', '2026-01-03T23:59:59.000Z')).toEqual([
        'three',
      ]);
      expect(await problems(admin, 'from=2026-01-03T00:00:00.000Z&sort=createdAt')).toEqual([
        'three',
        'four',
      ]);
      expect(await problems(admin, 'to=2026-01-01T00:00:00.000Z')).toEqual(['one']);
    });

    it('sorts by creation or update time in either direction, newest created first by default', async () => {
      const { admin } = await filed(['one', 'two', 'three']);
      expect(await problems(admin, '')).toEqual(['three', 'two', 'one']);
      expect(await problems(admin, 'sort=createdAt')).toEqual(['one', 'two', 'three']);
      expect(await problems(admin, 'sort=-createdAt')).toEqual(['three', 'two', 'one']);
      expect(await problems(admin, 'sort=updatedAt')).toEqual(['three', 'two', 'one']);
      expect(await problems(admin, 'sort=-updatedAt')).toEqual(['one', 'two', 'three']);
      expect((await admin.get('/api/tickets?sort=title')).statusCode).toBe(400);
    });

    it('combines a filter with paging: the total counts the matches only', async () => {
      const { admin } = await filed(['red 1', 'red 2', 'red 3', 'blue']);
      const page = TicketPage.parse(
        (await admin.get('/api/tickets?q=red&pageSize=2&page=2&sort=createdAt')).json(),
      );
      expect(page.data.map((row) => row.problem)).toEqual(['red 3']);
      expect(page.pagination).toMatchObject({ total: 3, totalPages: 2 });
    });
  });

  describe('notifications', () => {
    async function notifyAll() {
      const w = await world();
      const caller = new Browser(harness.app, harness.company.slug);
      await caller.csrf();
      expect((await caller.post('/api/auth/anonymous')).statusCode).toBe(201);
      await caller.csrf();
      const who = (await caller.get('/api/auth/me')).json<{ id: string }>().id;
      const notice = (recipient: { consumerId?: string; employeeId?: string }) => ({
        id: randomUUID(),
        version: 0,
        companyId: harness.company.id,
        type: 'STATUS_CHANGED' as const,
        content: 'Atualização',
        createdAt: new Date(),
        ...recipient,
      });
      await harness.db
        .insert(notification)
        .values([
          notice({ consumerId: who }),
          notice({ consumerId: who }),
          notice({ consumerId: w.anonymous.id }),
          notice({ consumerId: w.identified.id }),
          notice({ employeeId: w.admin.id }),
        ]);
      return { w, caller, who };
    }
    const unreadOf = (id: string) =>
      harness.db.query.notification
        .findMany()
        .then((rows) =>
          rows.filter((row) => (row.consumerId ?? row.employeeId) === id && !row.readAt),
        );

    it('counts and reads only the caller’s own, and bumps their version once', async () => {
      const { w, caller, who } = await notifyAll();
      expect((await caller.get('/api/notifications/unread-count')).json()).toEqual({ count: 2 });
      expect((await caller.post('/api/notifications/read-all')).statusCode).toBe(204);
      expect((await caller.get('/api/notifications/unread-count')).json()).toEqual({ count: 0 });

      const rows = await harness.db.query.notification.findMany();
      for (const row of rows) {
        const mine = row.consumerId === who;
        expect(row.readAt !== null, row.id).toBe(mine);
        expect(row.version, row.id).toBe(mine ? 1 : 0);
      }
      expect(await unreadOf(w.anonymous.id)).toHaveLength(1);
      expect(await unreadOf(w.identified.id)).toHaveLength(1);
      expect(await unreadOf(w.admin.id)).toHaveLength(1);

      // Idempotent: nothing left to read, so nothing changes.
      expect((await caller.post('/api/notifications/read-all')).statusCode).toBe(204);
      expect(
        (await harness.db.query.notification.findMany()).filter((r) => r.version === 1),
      ).toHaveLength(2);
    });

    it('keeps a staff member’s notifications apart from consumers’', async () => {
      const { w } = await notifyAll();
      const admin = await staffBrowser(w.admin);
      await admin.csrf();
      expect((await admin.get('/api/notifications/unread-count')).json()).toEqual({ count: 1 });
      expect(
        NotificationPage.parse((await admin.get('/api/notifications')).json()).pagination.total,
      ).toBe(1);
      expect((await admin.post('/api/notifications/read-all')).statusCode).toBe(204);
      expect((await admin.get('/api/notifications/unread-count')).json()).toEqual({ count: 0 });
      expect(await unreadOf(w.anonymous.id)).toHaveLength(1);
      expect(await unreadOf(w.identified.id)).toHaveLength(1);
    });
  });

  it('answers a plain 404 to a signed-in account and 401 to a visitor on an unmatched path', async () => {
    const visitor = harness.browser();
    for (const url of ['/api/nowhere', '/nowhere', '/api/tickets/not/a/route']) {
      const refused = await visitor.get(url);
      expect(refused.statusCode, url).toBe(401);
    }
    const w = await world();
    const admin = await staffBrowser(w.admin);
    for (const url of ['/api/nowhere', '/nowhere', '/api/tickets/not/a/route']) {
      const missing = await admin.get(url);
      expect(missing.statusCode, url).toBe(404);
      expect(missing.json()).toEqual({ message: 'Not found', fieldErrors: {} });
    }
  });
});

describe('the ticket columns added for submission', () => {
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

  let selected: Category;
  beforeEach(async () => {
    selected = await insertCategory(harness.db, harness.company.id, 'Atendimento');
  });
  async function insert(values: Partial<typeof ticket.$inferInsert>) {
    const owner = await insertAnonymousConsumer(harness.db, harness.company.id);
    return insertTicket(harness.db, {
      companyId: harness.company.id,
      categoryId: selected.id,
      consumerId: owner.id,
      ...values,
    });
  }

  it('holds a submission key and its hash together or not at all', async () => {
    const hash = 'a'.repeat(64);
    expect(await violatedConstraint(insert({ submissionKey: randomUUID() }))).toBe(
      'ticket_submission_complete',
    );
    expect(await violatedConstraint(insert({ submissionHash: hash }))).toBe(
      'ticket_submission_complete',
    );
    expect(
      await violatedConstraint(insert({ submissionKey: randomUUID(), submissionHash: 'ABC' })),
    ).toBe('ticket_submission_hash_format');
    const stored = await insert({ submissionKey: randomUUID(), submissionHash: hash });
    expect(stored.submissionHash).toBe(hash);
    expect((await insert({})).submissionKey).toBeNull();
  });

  it('keeps an incident date the contract can always encode', async () => {
    expect((await insert({ incidentDate: '2026-02-28' })).incidentDate).toBe('2026-02-28');
    expect((await insert({ incidentDate: '0001-01-01' })).incidentDate).toBe('0001-01-01');
    await expect(insert({ incidentDate: 'not a date' })).rejects.toThrow();
    expect(await violatedConstraint(insert({ incidentDate: '10000-01-01' }))).toBe(
      'ticket_incident_date_in_range',
    );
  });
});
