import { randomUUID } from 'node:crypto';

import type { AuditLogPage } from '@residencia/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { consumer, role, ticketEvent } from '../src/db/schema';
import { CSV_BOM } from '../src/modules/reports/csv';
import {
  insertAnonymousConsumer,
  insertCategory,
  insertCompany,
  insertEmployee,
  insertSector,
  insertTicket,
} from './support/fixtures';
import { type Browser, type Harness, startHarness } from './support/harness';

async function signInStaff(harness: Harness, employeeId: string, company?: string): Promise<Browser> {
  const browser = harness.browser();
  if (company) browser.company = company;
  const response = await browser.get(`/__test/sign-in/employee/${employeeId}`);
  expect(response.statusCode).toBe(204);
  await browser.csrf();
  return browser;
}

describe('reports CSV export and LGPD audit log', () => {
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

  it('denies export to consumers and staff without REPORT_EXPORT, and rejects inverted dates', async () => {
    const consumerBrowser = harness.browser();
    await consumerBrowser.csrf();
    const anonRes = await consumerBrowser.post('/api/auth/anonymous');
    expect(anonRes.statusCode).toBe(201);

    const consumerExport = await consumerBrowser.get('/api/reports/export');
    expect(consumerExport.statusCode).toBe(403);

    const mediator = await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: '52998224725',
      code: 'MEDIATOR',
    });
    const mediatorBrowser = await signInStaff(harness, mediator.id);
    expect((await mediatorBrowser.get('/api/reports/export')).statusCode).toBe(403);

    const admin = await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: '11144477735',
      code: 'ADMIN',
    });
    const adminBrowser = await signInStaff(harness, admin.id);
    const badRange = await adminBrowser.get(
      '/api/reports/export?from=2026-11-10T00:00:00.000Z&to=2026-11-01T00:00:00.000Z',
    );
    expect(badRange.statusCode).toBe(400);
  });

  it('exports LGPD-safe UTF-8 BOM CSV with formula neutralization, scope, DENUNCIA gating, and audit logging', async () => {
    const sectorA = await insertSector(harness.db, harness.company.id, 'Financeiro');
    const sectorB = await insertSector(harness.db, harness.company.id, 'Logística');
    const categoryFormula = await insertCategory(
      harness.db,
      harness.company.id,
      '=CMD|Cobrança, indevida',
      { sectorId: sectorA.id },
    );
    const categoryDelivery = await insertCategory(harness.db, harness.company.id, 'Entrega', {
      sectorId: sectorB.id,
    });
    const now = new Date();
    const [buyer] = await harness.db
      .insert(consumer)
      .values({
        id: randomUUID(),
        version: 0,
        companyId: harness.company.id,
        email: 'sigiloso@consumidor.test',
        passwordHash: '$argon2id$v=19$m=19456,t=2,p=1$fake$hash',
        name: 'Consumidor Privado',
        enabled: true,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const t1 = await insertTicket(harness.db, {
      companyId: harness.company.id,
      consumerId: buyer!.id,
      categoryId: categoryFormula.id,
      sectorId: sectorA.id,
      type: 'RECLAMACAO',
      status: 'IN_SERVICE',
      priority: 'HIGH',
      problem: 'Problema secreto com CPF 123.456.789-00',
    });
    await harness.db.insert(ticketEvent).values({
      id: randomUUID(),
      version: 0,
      companyId: harness.company.id,
      ticketId: t1.id,
      kind: 'REPLIED',
      actorKind: 'SYSTEM',
      actorId: null,
      note: null,
      occurredAt: new Date('2026-11-02T12:00:00.000Z'),
    });

    const tDenuncia = await insertTicket(harness.db, {
      companyId: harness.company.id,
      consumerId: buyer!.id,
      categoryId: categoryFormula.id,
      sectorId: sectorA.id,
      type: 'DENUNCIA',
      status: 'ROUTED',
    });

    const tOtherSector = await insertTicket(harness.db, {
      companyId: harness.company.id,
      consumerId: buyer!.id,
      categoryId: categoryDelivery.id,
      sectorId: sectorB.id,
      type: 'RECLAMACAO',
      status: 'SUBMITTED',
    });

    // Manager scoped to sectorA (has REPORT_EXPORT, does NOT have DENUNCIATION_VIEW)
    const manager = await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: '52998224725',
      code: 'MANAGER',
      sectorId: sectorA.id,
    });
    const managerBrowser = await signInStaff(harness, manager.id);

    // Manager cannot export another sector
    const forbiddenSector = await managerBrowser.get(`/api/reports/export?sectorId=${sectorB.id}`);
    expect(forbiddenSector.statusCode).toBe(403);

    // Manager export: only sectorA RECLAMACAO (no DENUNCIA, no sectorB, no consumer PII)
    const managerCsvRes = await managerBrowser.get('/api/reports/export');
    expect(managerCsvRes.statusCode).toBe(200);
    expect(managerCsvRes.headers['content-type']).toContain('text/csv');
    expect(managerCsvRes.headers['content-disposition']).toContain('relatorio-chamados.csv');

    const managerBody = managerCsvRes.body;
    expect(managerBody.startsWith(CSV_BOM)).toBe(true);
    expect(managerBody).toContain(t1.trackingCode);
    expect(managerBody).toContain('"\'=CMD|Cobrança, indevida"');
    expect(managerBody).toContain('2026-11-02T12:00:00.000Z');
    expect(managerBody).not.toContain(tDenuncia.trackingCode);
    expect(managerBody).not.toContain(tOtherSector.trackingCode);
    expect(managerBody).not.toContain('sigiloso@consumidor.test');
    expect(managerBody).not.toContain('Consumidor Privado');
    expect(managerBody).not.toContain('123.456.789-00');

    // Admin (INSTALLATION + DENUNCIATION_VIEW) sees all 3 tickets
    const admin = await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: '11144477735',
      code: 'ADMIN',
    });
    const adminBrowser = await signInStaff(harness, admin.id);
    const adminCsvRes = await adminBrowser.get('/api/reports/export');
    expect(adminCsvRes.statusCode).toBe(200);
    expect(adminCsvRes.body).toContain(t1.trackingCode);
    expect(adminCsvRes.body).toContain(tDenuncia.trackingCode);
    expect(adminCsvRes.body).toContain(tOtherSector.trackingCode);

    // Both exports were audited
    const auditRes = await adminBrowser.get('/api/admin/audit?action=REPORT_EXPORTED');
    expect(auditRes.statusCode).toBe(200);
    const auditPage = auditRes.json<AuditLogPage>();
    expect(auditPage.pagination.total).toBe(2);
    expect(auditPage.data[0]!.employeeId).toBe(admin.id);
    expect(auditPage.data[0]!.metadata).toMatchObject({ format: 'CSV', rowCount: 3 });
    expect(auditPage.data[1]!.employeeId).toBe(manager.id);
    expect(auditPage.data[1]!.metadata).toMatchObject({ format: 'CSV', rowCount: 1 });
  });

  it('records LGPD audit events for admin role and employee mutations without storing CPFs', async () => {
    const admin = await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: '11144477735',
      code: 'ADMIN',
      name: 'Admin Principal',
    });
    const adminBrowser = await signInStaff(harness, admin.id);

    const [mediatorRole] = await harness.db
      .select()
      .from(role)
      .where(eq(role.code, 'MEDIATOR'));
    expect(mediatorRole).toBeDefined();

    // 1. Update role metadata
    const patchRoleRes = await adminBrowser.send(
      {
        method: 'PATCH',
        url: `/api/admin/roles/${mediatorRole!.id}`,
        payload: { name: 'Mediador Sênior', description: 'Atendimento especializado' },
      },
      true,
    );
    expect(patchRoleRes.statusCode).toBe(200);

    // 2. Replace role permissions
    const putPermsRes = await adminBrowser.send(
      {
        method: 'PUT',
        url: `/api/admin/roles/${mediatorRole!.id}/permissions`,
        payload: { permissions: ['TICKET_VIEW_ASSIGNED', 'TICKET_RESPOND', 'MEDIATION_CONDUCT'] },
      },
      true,
    );
    expect(putPermsRes.statusCode).toBe(200);

    // 3. Create employee (with CPF)
    const sensitiveCpf = '39053344705';
    const createEmpRes = await adminBrowser.post('/api/admin/employees', {
      name: 'Novo Colaborador',
      cpf: sensitiveCpf,
      password: 'an-initial-staff-password',
      email: 'novo@empresa.test',
      roleId: mediatorRole!.id,
    });
    expect(createEmpRes.statusCode).toBe(201);
    const createdEmp = createEmpRes.json<{ id: string }>();

    // 4. Update employee
    const patchEmpRes = await adminBrowser.send(
      {
        method: 'PATCH',
        url: `/api/admin/employees/${createdEmp.id}`,
        payload: { enabled: false },
      },
      true,
    );
    expect(patchEmpRes.statusCode).toBe(200);

    // Verify audit log entries
    const auditRes = await adminBrowser.get('/api/admin/audit');
    expect(auditRes.statusCode).toBe(200);
    const auditPage = auditRes.json<AuditLogPage>();
    expect(auditPage.pagination.total).toBe(4);
    expect(auditPage.data.map((entry) => entry.action)).toEqual([
      'EMPLOYEE_UPDATED',
      'EMPLOYEE_CREATED',
      'ROLE_PERMISSIONS_UPDATED',
      'ROLE_UPDATED',
    ]);
    expect(auditPage.data[0]!.employeeName).toBe('Admin Principal');
    expect(JSON.stringify(auditPage)).not.toContain(sensitiveCpf);

    // Non-admin cannot read /api/admin/audit
    const manager = await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: '52998224725',
      code: 'MANAGER',
    });
    const managerBrowser = await signInStaff(harness, manager.id);
    expect((await managerBrowser.get('/api/admin/audit')).statusCode).toBe(403);

    // Company B admin sees zero audit logs from Company A (RLS isolation)
    const companyB = await insertCompany(harness.db, 'company-b');
    const adminB = await insertEmployee(harness.db, {
      companyId: companyB.id,
      cpf: '11144477735',
      code: 'ADMIN',
    });
    const adminBBrowser = await signInStaff(harness, adminB.id, companyB.slug);
    const auditBRes = await adminBBrowser.get('/api/admin/audit');
    expect(auditBRes.statusCode).toBe(200);
    expect(auditBRes.json<AuditLogPage>().pagination.total).toBe(0);
  });
});

describe('reports CSV export row cap', () => {
  let cappedHarness: Harness;

  beforeAll(async () => {
    cappedHarness = await startHarness({}, { reports: { exportMaxRows: 2 } });
  });

  beforeEach(async () => {
    await cappedHarness.reset();
  });

  afterAll(async () => {
    await cappedHarness.close();
  });

  it('rejects exports exceeding the maximum row cap with 400 and writes no audit entry', async () => {
    const cat = await insertCategory(cappedHarness.db, cappedHarness.company.id, 'Geral');
    const buyer = await insertAnonymousConsumer(cappedHarness.db, cappedHarness.company.id);
    for (let i = 0; i < 3; i += 1) {
      await insertTicket(cappedHarness.db, {
        companyId: cappedHarness.company.id,
        consumerId: buyer.id,
        categoryId: cat.id,
      });
    }

    const admin = await insertEmployee(cappedHarness.db, {
      companyId: cappedHarness.company.id,
      cpf: '11144477735',
      code: 'ADMIN',
    });
    const adminBrowser = await signInStaff(cappedHarness, admin.id);

    const exportRes = await adminBrowser.get('/api/reports/export');
    expect(exportRes.statusCode).toBe(400);

    const auditRes = await adminBrowser.get('/api/admin/audit');
    expect(auditRes.statusCode).toBe(200);
    expect(auditRes.json<AuditLogPage>().pagination.total).toBe(0);
  });
});
