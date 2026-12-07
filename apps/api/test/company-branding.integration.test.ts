import {
  AdminCompanyBrandingResponse,
  COMPANY_HEADER_NAME,
  PublicCompanyBrandingResponse,
} from '@residencia/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { company, companyBranding } from '../src/db/schema';
import { patch, signInConsumer, signInStaff, validCpf } from './support/admin';
import { insertCompany, insertEmployee } from './support/fixtures';
import { Browser, type Harness, startHarness } from './support/harness';

const ADMIN_CPF = validCpf('111444777');

const EMPTY_BRANDING = {
  logoUrl: null,
  primaryColor: null,
  secondaryColor: null,
  backgroundColor: null,
  termsOfUse: null,
  supportChannels: null,
};

describe('company branding', () => {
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

  const brandingRows = () => harness.db.select().from(companyBranding);

  /** An administrator of another company, signed in under that company's slug. */
  async function signInAdminOf(slug: string, cpf: string) {
    const other = await insertCompany(harness.db, slug);
    const employee = await insertEmployee(harness.db, { companyId: other.id, cpf, code: 'ADMIN' });
    const browser = new Browser(harness.app, slug);
    expect((await browser.get(`/__test/sign-in/employee/${employee.id}`)).statusCode).toBe(204);
    await browser.csrf();
    return { company: other, browser };
  }

  describe('public read', () => {
    it('answers any visitor naming the company, with null fields before any edit', async () => {
      const response = await harness.browser().get('/api/company/branding');
      expect(response.statusCode, response.body).toBe(200);
      expect(response.json()).toStrictEqual({
        ...EMPTY_BRANDING,
        slug: harness.company.slug,
        tradeName: harness.company.tradeName,
      });
      expect(response.json()).not.toHaveProperty('legalName');
      expect(response.json()).not.toHaveProperty('cpfCnpj');
      expect(response.json()).not.toHaveProperty('companyId');
      expect(await brandingRows()).toHaveLength(0);
    });

    it('answers 404 without a company, or for an unknown or disabled one', async () => {
      const none = new Browser(harness.app, null);
      const unknown = new Browser(harness.app, 'no-such-company');
      for (const browser of [none, unknown]) {
        const response = await browser.get('/api/company/branding');
        expect(response.statusCode).toBe(404);
        expect(response.json()).toMatchObject({ message: 'Company not found' });
      }
      await harness.db
        .update(company)
        .set({ enabled: false })
        .where(eq(company.id, harness.company.id));
      expect((await harness.browser().get('/api/company/branding')).statusCode).toBe(404);
    });

    it('reflects what an administrator saved', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      expect(
        (
          await patch(admin, '/api/admin/branding', {
            logoUrl: 'https://cdn.example.com/logo.png',
            primaryColor: '#112233',
            supportChannels: 'WhatsApp (11) 4000-0000',
          })
        ).statusCode,
      ).toBe(200);

      const response = await harness.browser().get('/api/company/branding');
      expect(response.statusCode).toBe(200);
      expect(PublicCompanyBrandingResponse.parse(response.json())).toStrictEqual({
        ...EMPTY_BRANDING,
        logoUrl: 'https://cdn.example.com/logo.png',
        primaryColor: '#112233',
        supportChannels: 'WhatsApp (11) 4000-0000',
        slug: harness.company.slug,
        tradeName: harness.company.tradeName,
      });
      expect(response.json()).not.toHaveProperty('legalName');
      expect(response.json()).not.toHaveProperty('cpfCnpj');
    });
  });

  describe('administration', () => {
    it('turns away visitors, consumers and staff without INSTALLATION_CONFIGURE', async () => {
      const visitor = harness.browser();
      await visitor.csrf();
      const callers: [number, Browser][] = [
        [401, visitor],
        [403, await signInConsumer(harness)],
        [403, await signInStaff(harness, 'MEDIATOR', validCpf('222333444'))],
        [403, await signInStaff(harness, 'MANAGER', validCpf('333444555'))],
      ];
      for (const [status, caller] of callers) {
        expect((await caller.get('/api/admin/branding')).statusCode, `${status} GET`).toBe(status);
        expect(
          (await patch(caller, '/api/admin/branding', { primaryColor: '#000000' })).statusCode,
          `${status} PATCH`,
        ).toBe(status);
      }
      expect(await brandingRows()).toHaveLength(0);
    });

    it('needs a CSRF token to change branding', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const response = await admin.send({
        method: 'PATCH',
        url: '/api/admin/branding',
        payload: { primaryColor: '#000000' },
      });
      expect(response.statusCode).toBe(403);
      expect(await brandingRows()).toHaveLength(0);
    });

    it('shows the legal identity and null branding before the first edit', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const response = await admin.get('/api/admin/branding');
      expect(response.statusCode, response.body).toBe(200);
      expect(AdminCompanyBrandingResponse.parse(response.json())).toStrictEqual({
        ...EMPTY_BRANDING,
        companyId: harness.company.id,
        slug: harness.company.slug,
        legalName: harness.company.legalName,
        tradeName: harness.company.tradeName,
        cpfCnpj: harness.company.cpfCnpj,
        updatedAt: null,
        version: null,
      });
    });

    it('answers 409 to a version that no longer matches, including before the first edit', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);

      const early = await patch(admin, '/api/admin/branding', {
        primaryColor: '#000000',
        version: 0,
      });
      expect(early.statusCode, early.body).toBe(409);
      expect(await brandingRows()).toHaveLength(0);

      const created = await patch(admin, '/api/admin/branding', {
        primaryColor: '#000000',
        version: null,
      });
      expect(created.statusCode, created.body).toBe(200);
      expect(created.json()).toMatchObject({ version: 0 });

      const stale = await patch(admin, '/api/admin/branding', {
        primaryColor: '#ffffff',
        version: null,
      });
      expect(stale.statusCode, stale.body).toBe(409);
      const current = await patch(admin, '/api/admin/branding', {
        primaryColor: '#ffffff',
        version: 0,
      });
      expect(current.json()).toMatchObject({ primaryColor: '#ffffff', version: 1 });
    });

    it('creates branding on the first edit, then updates only the fields sent', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const created = await patch(admin, '/api/admin/branding', {
        logoUrl: ' HTTPS://cdn.example.com/logo.png ',
        primaryColor: '#A1B2C3',
        secondaryColor: '#000000',
        termsOfUse: '  Termos de uso  ',
      });
      expect(created.statusCode, created.body).toBe(200);
      const first = AdminCompanyBrandingResponse.parse(created.json());
      expect(first).toMatchObject({
        companyId: harness.company.id,
        legalName: harness.company.legalName,
        logoUrl: 'https://cdn.example.com/logo.png',
        primaryColor: '#a1b2c3',
        secondaryColor: '#000000',
        backgroundColor: null,
        termsOfUse: 'Termos de uso',
        supportChannels: null,
      });
      expect(first.updatedAt).not.toBeNull();
      const [row] = await brandingRows();
      expect(row).toMatchObject({ companyId: harness.company.id, version: 0 });

      const updated = await patch(admin, '/api/admin/branding', {
        backgroundColor: '#FFFFFF',
        supportChannels: 'suporte@example.com',
      });
      expect(updated.statusCode, updated.body).toBe(200);
      expect(updated.json()).toMatchObject({
        logoUrl: 'https://cdn.example.com/logo.png',
        primaryColor: '#a1b2c3',
        secondaryColor: '#000000',
        backgroundColor: '#ffffff',
        termsOfUse: 'Termos de uso',
        supportChannels: 'suporte@example.com',
      });
      const rows = await brandingRows();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ id: row!.id, version: 1 });

      const read = await admin.get('/api/admin/branding');
      expect(read.json()).toStrictEqual(updated.json());
    });

    it('clears a field sent as null and keeps the rest', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      await patch(admin, '/api/admin/branding', {
        logoUrl: 'https://cdn.example.com/logo.png',
        primaryColor: '#123456',
      });
      const cleared = await patch(admin, '/api/admin/branding', { logoUrl: null });
      expect(cleared.statusCode, cleared.body).toBe(200);
      expect(cleared.json()).toMatchObject({ logoUrl: null, primaryColor: '#123456' });
      expect((await brandingRows())[0]).toMatchObject({ logoUrl: null, primaryColor: '#123456' });
    });

    it('refuses an empty body, a malformed color and a non-http logo', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      for (const payload of [
        {},
        { primaryColor: '#fff' },
        { backgroundColor: 'red' },
        { logoUrl: 'javascript:alert(1)' },
        { logoUrl: 'data:image/png;base64,aaa' },
        { logoUrl: 'http:example.com' },
      ]) {
        const response = await patch(admin, '/api/admin/branding', payload);
        expect(response.statusCode, JSON.stringify(payload)).toBe(400);
      }
      expect(await brandingRows()).toHaveLength(0);
    });
  });

  describe('between companies', () => {
    it('keeps each company to its own branding', async () => {
      const adminA = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const b = await signInAdminOf('company-b', validCpf('444555666'));

      expect(
        (await patch(adminA, '/api/admin/branding', { primaryColor: '#aaaaaa' })).statusCode,
      ).toBe(200);
      expect(
        (await patch(b.browser, '/api/admin/branding', { primaryColor: '#bbbbbb' })).statusCode,
      ).toBe(200);

      const rows = await brandingRows();
      expect(rows.map((row) => [row.companyId, row.primaryColor]).sort()).toStrictEqual(
        [
          [harness.company.id, '#aaaaaa'],
          [b.company.id, '#bbbbbb'],
        ].sort(),
      );

      expect((await adminA.get('/api/admin/branding')).json()).toMatchObject({
        companyId: harness.company.id,
        primaryColor: '#aaaaaa',
      });
      expect((await b.browser.get('/api/admin/branding')).json()).toMatchObject({
        companyId: b.company.id,
        primaryColor: '#bbbbbb',
      });
      expect((await harness.browser().get('/api/company/branding')).json()).toMatchObject({
        slug: harness.company.slug,
        primaryColor: '#aaaaaa',
      });
      expect(
        (await new Browser(harness.app, 'company-b').get('/api/company/branding')).json(),
      ).toMatchObject({ slug: 'company-b', primaryColor: '#bbbbbb' });
    });

    it("signs an administrator out under another company's header", async () => {
      const adminA = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const b = await signInAdminOf('company-b', validCpf('444555666'));
      await patch(b.browser, '/api/admin/branding', { primaryColor: '#bbbbbb' });

      const headers = { [COMPANY_HEADER_NAME]: 'company-b' };
      expect(
        (await adminA.send({ method: 'GET', url: '/api/admin/branding', headers })).statusCode,
      ).toBe(401);
      const write = await adminA.send(
        {
          method: 'PATCH',
          url: '/api/admin/branding',
          headers,
          payload: { primaryColor: '#000000' },
        },
        true,
      );
      expect(write.statusCode).toBe(401);
      expect(
        (await brandingRows()).find((row) => row.companyId === b.company.id)?.primaryColor,
      ).toBe('#bbbbbb');
    });
  });
});
