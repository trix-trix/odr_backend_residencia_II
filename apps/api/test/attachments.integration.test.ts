import { randomUUID } from 'node:crypto';
import { readdirSync } from 'node:fs';
import path from 'node:path';

import type { CreateUploadResponse } from '@residencia/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { attachment, company, conversation, ticket as ticketTable } from '../src/db/schema';
import type { Category, Sector, Ticket } from '../src/db/schema';
import { hashUploadedFiles, sweepExpiredUploads } from '../src/modules/attachments/maintenance';
import {
  insertCategory,
  insertCompany,
  insertConversation,
  insertEmployee,
  insertMessage,
  insertSector,
  insertTicket,
  pdf,
  png,
  sha256,
} from './support/fixtures';
import {
  Browser,
  type Harness,
  clearDatabase,
  clearStorage,
  startHarness,
} from './support/harness';

const MAX_FILE_BYTES = 64 * 1024;

/**
 * The upload contract end to end, against real PostgreSQL, Redis sessions and
 * the local store's signed URLs. Files never pass through the API: a client
 * asks for an upload URL, PUTs the bytes there, then confirms.
 */
describe('attachments', () => {
  let harness: Harness;
  let sector: Sector;
  let otherSector: Sector;
  let category: Category;
  const browsers: Browser[] = [];

  const ticketUploads = (owner: Pick<Ticket, 'id'>) => `/api/tickets/${owner.id}/attachments`;
  const messageUploads = (id: string) => `/api/messages/${id}/attachments`;

  /** The storage PUT: no session cookie, only the signed URL and its headers. */
  function put(
    upload: CreateUploadResponse['upload'],
    content: Buffer,
    headers: Record<string, string> = {},
  ) {
    return harness.app.inject({
      method: upload.method,
      url: upload.url,
      headers: { ...upload.headers, ...headers },
      payload: content,
    });
  }

  async function start(
    from: Browser,
    url: string,
    filename: string,
    contentType: string,
    size: number,
  ) {
    return from.post(url, { filename, contentType, size });
  }

  /** Asks, uploads and confirms; returns the confirmation response. */
  async function upload(
    from: Browser,
    url: string,
    content: Buffer,
    filename = 'arquivo.png',
    contentType = 'image/png',
  ) {
    const started = await start(from, url, filename, contentType, content.length);
    expect(started.statusCode, started.body).toBe(201);
    const { attachment: pending, upload: target } = started.json<CreateUploadResponse>();
    expect((await put(target, content)).statusCode).toBe(200);
    return from.post(`/api/attachments/${pending.id}/complete`);
  }

  async function uploadedId(from: Browser, url: string, content: Buffer) {
    const completed = await upload(from, url, content);
    expect(completed.statusCode, completed.body).toBe(200);
    return completed.json<{ id: string }>().id;
  }

  async function download(from: Browser, id: string) {
    const redirect = await from.get(`/api/attachments/${id}/content`);
    if (redirect.statusCode !== 302) {
      return redirect;
    }
    return harness.app.inject({ method: 'GET', url: redirect.headers['location'] as string });
  }

  async function anonymousConsumer() {
    const signedIn = harness.browser();
    browsers.push(signedIn);
    await signedIn.csrf();
    const created = await signedIn.post('/api/auth/anonymous');
    signedIn.id = created.json<{ account: { id: string } }>().account.id;
    await signedIn.csrf(); // Signing in rotates the token.
    return signedIn;
  }

  async function staff(
    code: 'MEDIATOR' | 'MANAGER' | 'ADMIN',
    worksIn: Sector | null,
    cpf: string,
  ) {
    const employee = await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf,
      code,
      sectorId: worksIn?.id ?? null,
    });
    const signedIn = harness.browser();
    browsers.push(signedIn);
    expect((await signedIn.get(`/__test/sign-in/employee/${employee.id}`)).statusCode).toBe(204);
    await signedIn.csrf();
    signedIn.id = employee.id;
    return signedIn;
  }

  const openTicket = (consumerId: string, routedTo: Sector, assigneeId: string | null = null) =>
    insertTicket(harness.db, {
      companyId: harness.company.id,
      consumerId,
      categoryId: category.id,
      status: 'IN_SERVICE',
      sectorId: routedTo.id,
      assigneeId,
    });

  const storedFiles = () =>
    readdirSync(path.join(harness.storageRoot, 'companies'), {
      recursive: true,
      withFileTypes: true,
    }).filter((entry) => entry.isFile() && !entry.name.endsWith('.part'));

  beforeAll(async () => {
    harness = await startHarness();
  });

  beforeEach(async () => {
    await harness.reset();
    clearStorage(harness.storageRoot);
    sector = await insertSector(harness.db, harness.company.id, 'Atendimento');
    otherSector = await insertSector(harness.db, harness.company.id, 'Ouvidoria');
    category = await insertCategory(harness.db, harness.company.id, 'Cobrança indevida');
  });

  afterEach(async () => {
    const ids = browsers.splice(0).flatMap((used) => used.sessionIds);
    if (ids.length > 0) {
      await harness.redis.del(ids.map((id) => harness.sessionKey(id)));
    }
  });

  afterAll(async () => {
    await clearDatabase(harness.db);
    await harness.close();
  });

  it('uploads straight to storage, confirms, and serves the file back inertly', async () => {
    const owner = await anonymousConsumer();
    const filed = await openTicket(owner.id!, sector);
    const image = png(2048);

    const started = await start(
      owner,
      ticketUploads(filed),
      '../../tmp/foto‮gnp.exe',
      'image/png',
      image.length,
    );
    expect(started.statusCode).toBe(201);
    const { attachment: pending, upload: target } = started.json<CreateUploadResponse>();
    expect(pending).toMatchObject({
      ticketId: filed.id,
      messageId: null,
      status: 'PENDING',
      filename: 'fotognp.exe.png',
      sha256: null,
    });
    expect(pending).not.toHaveProperty('storageKey');
    expect(target).toMatchObject({ method: 'PUT', headers: { 'Content-Type': 'image/png' } });

    // Not visible to anyone, the uploader included, until confirmed.
    expect((await owner.get(`/api/attachments/${pending.id}`)).statusCode).toBe(404);
    expect((await owner.get(`/api/tickets/${filed.id}/attachments`)).json()).toStrictEqual([]);

    expect((await put(target, image)).statusCode).toBe(200);
    const confirmed = await owner.post(`/api/attachments/${pending.id}/complete`);
    expect(confirmed.statusCode).toBe(200);
    expect(confirmed.json()).toMatchObject({
      id: pending.id,
      status: 'READY',
      sizeBytes: image.length,
    });
    // Confirming again is harmless.
    expect((await owner.post(`/api/attachments/${pending.id}/complete`)).statusCode).toBe(200);

    // The hash is computed afterwards, from what storage holds.
    expect(await hashUploadedFiles(harness.app)).toBe(1);
    expect((await owner.get(`/api/attachments/${pending.id}`)).json()).toMatchObject({
      sha256: sha256(image),
    });

    const redirect = await owner.get(`/api/attachments/${pending.id}/content`);
    expect(redirect.statusCode).toBe(302);
    expect(redirect.headers['cache-control']).toBe('no-store');
    const downloaded = await harness.app.inject({
      method: 'GET',
      url: redirect.headers['location'] as string,
    });
    expect(downloaded.statusCode).toBe(200);
    expect(downloaded.rawPayload).toStrictEqual(image);
    expect(downloaded.headers['content-type']).toBe('image/png');
    expect(downloaded.headers['content-disposition']).toMatch(/^attachment;.*fotognp\.exe\.png/);
    expect(downloaded.headers['content-security-policy']).toBe("default-src 'none'; sandbox");
    expect(downloaded.headers['x-content-type-options']).toBe('nosniff');

    expect(
      (await owner.get(`/api/tickets/${filed.id}/attachments`))
        .json<{ id: string }[]>()
        .map((f) => f.id),
    ).toStrictEqual([pending.id]);
    expect(storedFiles()).toHaveLength(1);
  });

  it('keeps files under the company’s own prefix, out of reach of another company', async () => {
    const owner = await anonymousConsumer();
    const filed = await openTicket(owner.id!, sector);
    const id = await uploadedId(owner, ticketUploads(filed), png(1024));

    const [stored] = await harness.db.select().from(attachment).where(eq(attachment.id, id));
    expect(stored!.companyId).toBe(harness.company.id);
    expect(stored!.storageKey).toBe(`companies/${harness.company.id}/tickets/${filed.id}/${id}`);
    expect(storedFiles().map((entry) => entry.parentPath)).toStrictEqual([
      path.join(harness.storageRoot, 'companies', harness.company.id, 'tickets', filed.id),
    ]);

    // A consumer of another company, signed in there, finds neither the file nor the chamado.
    const other = await insertCompany(harness.db, 'other-company');
    const stranger = new Browser(harness.app, other.slug);
    browsers.push(stranger);
    await stranger.csrf();
    expect((await stranger.post('/api/auth/anonymous')).statusCode).toBe(201);
    await stranger.csrf();
    expect((await stranger.get(`/api/attachments/${id}`)).statusCode).toBe(404);
    expect((await stranger.get(`/api/attachments/${id}/content`)).statusCode).toBe(404);
    expect((await stranger.get(`/api/tickets/${filed.id}/attachments`)).statusCode).toBe(404);
    expect(
      (await start(stranger, ticketUploads(filed), 'x.png', 'image/png', 256)).statusCode,
    ).toBe(404);

    // And the owner's session means nothing under the other company's header.
    owner.company = other.slug;
    expect((await owner.get(`/api/attachments/${id}`)).statusCode).toBe(401);
  });

  describe('opening the download as a plain link', () => {
    // A browser link cannot send X-Company, so this one route also reads `?company=<slug>`.
    async function link(owner: Browser) {
      const filed = await openTicket(owner.id!, sector);
      const id = await uploadedId(owner, ticketUploads(filed), png(1024));
      const plain = new Browser(harness.app, null);
      plain.cookie = owner.cookie;
      return { id, plain };
    }
    const slug = () => harness.company.slug;

    it('resolves the company from the query when the header is absent', async () => {
      const owner = await anonymousConsumer();
      const { id, plain } = await link(owner);

      const redirect = await plain.get(`/api/attachments/${id}/content?company=${slug()}`);
      expect(redirect.statusCode, redirect.body).toBe(302);
      const downloaded = await harness.app.inject({
        method: 'GET',
        url: redirect.headers['location'] as string,
      });
      expect(downloaded.statusCode).toBe(200);

      // Without the query, as before: no company, uniform 404.
      const bare = await plain.get(`/api/attachments/${id}/content`);
      expect(bare.statusCode).toBe(404);
      expect(bare.json<{ message: string }>().message).toBe('Company not found');
    });

    it('answers a missing, malformed, unknown, repeated or disabled company alike', async () => {
      const owner = await anonymousConsumer();
      const { id, plain } = await link(owner);
      const gone = await insertCompany(harness.db, 'gone-company');
      await harness.db.update(company).set({ enabled: false }).where(eq(company.id, gone.id));

      const expected = (await plain.get(`/api/attachments/${id}/content`)).json<unknown>();
      for (const query of [
        'company=',
        'company=NOT%20A%20SLUG',
        'company=unknown-company',
        'company=gone-company',
        `company=${slug()}&company=${slug()}`,
        `Company=${slug()}`,
      ]) {
        const response = await plain.get(`/api/attachments/${id}/content?${query}`);
        expect(response.statusCode, query).toBe(404);
        expect(response.json(), query).toStrictEqual(expected);
      }
    });

    it('still needs a session that belongs to that company', async () => {
      const owner = await anonymousConsumer();
      const { id, plain } = await link(owner);
      const other = await insertCompany(harness.db, 'other-company');

      // The session was issued for the harness company, so under another it is no session.
      const wrongCompany = await plain.get(`/api/attachments/${id}/content?company=${other.slug}`);
      expect(wrongCompany.statusCode).toBe(401);
      const visitor = new Browser(harness.app, null);
      expect(
        (await visitor.get(`/api/attachments/${id}/content?company=${slug()}`)).statusCode,
      ).toBe(401);

      // And the other company's own consumer finds nothing of this company's.
      const stranger = new Browser(harness.app, other.slug);
      browsers.push(stranger);
      await stranger.csrf();
      await stranger.post('/api/auth/anonymous');
      const plainStranger = new Browser(harness.app, null);
      plainStranger.cookie = stranger.cookie;
      expect(
        (await plainStranger.get(`/api/attachments/${id}/content?company=${other.slug}`))
          .statusCode,
      ).toBe(404);
      expect(
        (await plainStranger.get(`/api/attachments/${id}/content?company=${slug()}`)).statusCode,
      ).toBe(401);
    });

    it('lets a header that is present win over the query', async () => {
      const owner = await anonymousConsumer();
      const { id, plain } = await link(owner);
      const send = (header: string, query: string) =>
        plain.send({
          method: 'GET',
          url: `/api/attachments/${id}/content?company=${query}`,
          headers: { 'X-Company': header },
        });
      expect((await send(slug(), slug())).statusCode).toBe(302);
      // A bad header is not rescued by a good query.
      expect((await send('unknown-company', slug())).statusCode).toBe(404);
      // A good header is not overridden by another company in the query.
      expect((await send(slug(), 'other-company')).statusCode).toBe(302);
    });

    it('does not work on any route that has not opted in', async () => {
      const owner = await anonymousConsumer();
      const { id, plain } = await link(owner);
      const filed = (await harness.db.select().from(ticketTable))[0]!;
      for (const url of [
        `/api/attachments/${id}`,
        `/api/tickets/${filed.id}/attachments`,
        `/api/tickets/${filed.id}`,
        '/api/categories',
        '/api/auth/me',
        '/api/admin/probe',
      ]) {
        const response = await plain.get(`${url}?company=${slug()}`);
        expect(response.statusCode, url).toBe(404);
        expect(response.json<{ message: string }>().message, url).toBe('Company not found');
      }
      // Writes neither: a plain link is a GET.
      const post = await plain.send(
        {
          method: 'POST',
          url: `/api/attachments/${id}/complete?company=${slug()}`,
        },
        true,
      );
      expect(post.statusCode).toBe(404);
    });
  });

  it('judges the type by the bytes that arrived, not by what the client declared', async () => {
    const owner = await anonymousConsumer();
    const filed = await openTicket(owner.id!, sector);

    // An unaccepted type is refused before any URL is issued.
    expect(
      (await start(owner, ticketUploads(filed), 'desenho.svg', 'image/svg+xml', 10)).statusCode,
    ).toBe(415);

    const html = Buffer.from('<html><script>alert(1)</script></html>');
    const disguised = await upload(owner, ticketUploads(filed), html);
    expect(disguised.statusCode).toBe(415);
    expect(disguised.json<{ message: string }>().message).toBe('This file type is not accepted');
    // Refused uploads leave neither a row nor an object.
    expect(await harness.db.$count(attachment)).toBe(0);
    expect(storedFiles()).toHaveLength(0);

    const asPdf = await upload(
      owner,
      ticketUploads(filed),
      pdf(512),
      'foto.png',
      'application/pdf',
    );
    expect(asPdf.statusCode).toBe(200);
    expect(asPdf.json()).toMatchObject({
      contentType: 'application/pdf',
      filename: 'foto.png.pdf',
    });
  });

  it('holds storage to the signed type and size', async () => {
    const owner = await anonymousConsumer();
    const filed = await openTicket(owner.id!, sector);
    const started = (
      await start(owner, ticketUploads(filed), 'a.png', 'image/png', 1024)
    ).json<CreateUploadResponse>();

    expect((await put(started.upload, png(1024), { 'Content-Type': 'text/html' })).statusCode).toBe(
      403,
    );
    expect((await put(started.upload, png(2048))).statusCode).toBe(403);
    // Confirming before anything arrived.
    expect(
      (await owner.post(`/api/attachments/${started.attachment.id}/complete`)).statusCode,
    ).toBe(409);

    expect((await put(started.upload, png(1024))).statusCode).toBe(200);
    // The same URL cannot replace what was stored.
    expect((await put(started.upload, png(1024))).statusCode).toBe(412);
  });

  it('tells someone who cannot read the chamado that nothing exists', async () => {
    const owner = await anonymousConsumer();
    const filed = await openTicket(owner.id!, sector);
    const id = await uploadedId(owner, ticketUploads(filed), png(256));
    const pendingId = (
      await start(owner, ticketUploads(filed), 'b.png', 'image/png', 256)
    ).json<CreateUploadResponse>().attachment.id;
    const stranger = await anonymousConsumer();

    expect((await stranger.get(`/api/attachments/${id}/content`)).statusCode).toBe(404);
    const metadata = await stranger.get(`/api/attachments/${id}`);
    expect(metadata.statusCode).toBe(404);
    expect(metadata.json<{ message: string }>().message).toBe('Attachment not found');
    expect((await stranger.get(`/api/tickets/${filed.id}/attachments`)).statusCode).toBe(404);
    expect(
      (await start(stranger, ticketUploads(filed), 'x.png', 'image/png', 256)).statusCode,
    ).toBe(404);
    expect((await stranger.post(`/api/attachments/${pendingId}/complete`)).statusCode).toBe(404);

    expect((await harness.browser().get(`/api/attachments/${id}/content`)).statusCode).toBe(401);
    expect(
      (
        await owner.post(
          ticketUploads(filed),
          { filename: 'x.png', contentType: 'image/png', size: 1 },
          false,
        )
      ).statusCode,
    ).toBe(403);
  });

  it('lets staff read by assignment or scope, but not file on the consumer’s behalf', async () => {
    const owner = await anonymousConsumer();
    const assigned = await staff('MEDIATOR', sector, '52998224725');
    const colleague = await staff('MEDIATOR', sector, '11144477735');
    const manager = await staff('MANAGER', sector, '39053344705');
    const elsewhere = await staff('MANAGER', otherSector, '15350946056');
    const admin = await staff('ADMIN', null, '71428793860');
    const filed = await openTicket(owner.id!, sector, assigned.id ?? null);
    const id = await uploadedId(owner, ticketUploads(filed), png(256));

    expect((await download(assigned, id)).statusCode).toBe(200);
    expect((await download(manager, id)).statusCode).toBe(200);
    expect((await download(admin, id)).statusCode).toBe(200);
    expect((await download(colleague, id)).statusCode).toBe(404);
    expect((await download(elsewhere, id)).statusCode).toBe(404);

    expect(
      (await start(assigned, ticketUploads(filed), 'x.png', 'image/png', 256)).statusCode,
    ).toBe(403);
  });

  it('attaches conversation files to the message their author wrote', async () => {
    const owner = await anonymousConsumer();
    const mediator = await staff('MEDIATOR', sector, '52998224725');
    const filed = await openTicket(owner.id!, sector, mediator.id ?? null);
    const thread = await insertConversation(harness.db, harness.company.id, filed.id, 'ATTENDANCE');
    const consumerReply = await insertMessage(
      harness.db,
      harness.company.id,
      thread.id,
      'CONSUMER',
      owner.id ?? null,
    );
    const staffReply = await insertMessage(
      harness.db,
      harness.company.id,
      thread.id,
      'EMPLOYEE',
      mediator.id ?? null,
    );

    const sent = await upload(
      owner,
      messageUploads(consumerReply.id),
      pdf(1024),
      'recibo.pdf',
      'application/pdf',
    );
    expect(sent.json()).toMatchObject({ ticketId: null, messageId: consumerReply.id });
    const answered = await upload(
      mediator,
      messageUploads(staffReply.id),
      pdf(1024),
      'resposta.pdf',
      'application/pdf',
    );
    expect(answered.json()).toMatchObject({ uploadedByKind: 'EMPLOYEE' });

    expect(
      (await start(owner, messageUploads(staffReply.id), 'x.pdf', 'application/pdf', 64))
        .statusCode,
    ).toBe(403);
    expect(
      (await start(mediator, messageUploads(consumerReply.id), 'x.pdf', 'application/pdf', 64))
        .statusCode,
    ).toBe(403);

    const sentId = sent.json<{ id: string }>().id;
    expect(
      (await owner.get(`/api/messages/${consumerReply.id}/attachments`))
        .json<{ id: string }[]>()
        .map((f) => f.id),
    ).toStrictEqual([sentId]);
    expect((await owner.get(`/api/tickets/${filed.id}/attachments`)).json()).toStrictEqual([]);
    expect(
      (await (await anonymousConsumer()).get(`/api/messages/${consumerReply.id}/attachments`))
        .statusCode,
    ).toBe(404);

    await harness.db
      .update(conversation)
      .set({ closedAt: new Date() })
      .where(eq(conversation.id, thread.id));
    const closed = await start(
      owner,
      messageUploads(consumerReply.id),
      'x.pdf',
      'application/pdf',
      64,
    );
    expect(closed.statusCode).toBe(409);
    expect(closed.json<{ message: string }>().message).toBe('This conversation is closed');
  });

  it('refuses oversized, empty and malformed requests', async () => {
    const owner = await anonymousConsumer();
    const filed = await openTicket(owner.id!, sector);

    expect(
      (await start(owner, ticketUploads(filed), 'grande.png', 'image/png', MAX_FILE_BYTES + 1))
        .statusCode,
    ).toBe(413);
    const empty = await start(owner, ticketUploads(filed), 'vazio.png', 'image/png', 0);
    expect(empty.statusCode).toBe(400);
    expect(empty.json<{ fieldErrors: Record<string, string> }>().fieldErrors).toHaveProperty(
      'size',
    );
    expect((await owner.get('/api/attachments/not-a-uuid')).statusCode).toBe(400);
    expect((await upload(owner, ticketUploads(filed), png(MAX_FILE_BYTES))).statusCode).toBe(200);
  });

  it('limits the files on a chamado, counting messages and open reservations', async () => {
    const owner = await anonymousConsumer();
    const filed = await openTicket(owner.id!, sector);
    const thread = await insertConversation(harness.db, harness.company.id, filed.id, 'ATTENDANCE');
    const reply = await insertMessage(
      harness.db,
      harness.company.id,
      thread.id,
      'CONSUMER',
      owner.id ?? null,
    );

    await uploadedId(owner, ticketUploads(filed), png(1024));
    await uploadedId(owner, messageUploads(reply.id), png(1024));
    // Started but not uploaded: still holds its place.
    expect((await start(owner, ticketUploads(filed), '3.png', 'image/png', 1024)).statusCode).toBe(
      201,
    );

    const fourth = await start(owner, ticketUploads(filed), '4.png', 'image/png', 1024);
    expect(fourth.statusCode).toBe(409);
    expect(fourth.json<{ message: string }>().message).toBe('A chamado may hold at most 3 files');
  });

  it('limits the bytes on a chamado', async () => {
    const owner = await anonymousConsumer();
    const filed = await openTicket(owner.id!, sector);

    await uploadedId(owner, ticketUploads(filed), png(60 * 1024));
    const over = await start(owner, ticketUploads(filed), '2.png', 'image/png', 60 * 1024);
    expect(over.statusCode).toBe(409);
    expect(over.json<{ message: string }>().message).toBe(
      'A chamado may hold at most 102400 bytes of files',
    );
    expect(
      (await start(owner, ticketUploads(filed), '2.png', 'image/png', 40 * 1024)).statusCode,
    ).toBe(201);
  });

  it('lets no burst of upload requests overshoot the per-chamado limit', async () => {
    const owner = await anonymousConsumer();
    const filed = await openTicket(owner.id!, sector);

    const responses = await Promise.all(
      Array.from({ length: 6 }, (_, index) =>
        start(owner, ticketUploads(filed), `${index}.png`, 'image/png', 1024),
      ),
    );
    expect(responses.filter((response) => response.statusCode === 201)).toHaveLength(3);
    expect(responses.filter((response) => response.statusCode === 409)).toHaveLength(3);
  });

  it('rate-limits upload requests per account', async () => {
    const owner = await anonymousConsumer();
    const filed = await openTicket(owner.id!, sector);

    const statuses: number[] = [];
    for (let attempt = 0; attempt < 11; attempt++) {
      statuses.push(
        (await start(owner, ticketUploads(filed), 'x.png', 'image/png', 10)).statusCode,
      );
    }
    expect(statuses.slice(0, 10)).not.toContain(429);
    expect(statuses[10]).toBe(429);
  });

  it('accepts nothing on a closed chamado, whose files stay readable', async () => {
    const owner = await anonymousConsumer();
    const filed = await openTicket(owner.id!, sector);
    const id = await uploadedId(owner, ticketUploads(filed), png(256));
    const late = (
      await start(owner, ticketUploads(filed), 'tarde.png', 'image/png', 256)
    ).json<CreateUploadResponse>();
    expect((await put(late.upload, png(256))).statusCode).toBe(200);

    await harness.db
      .update(ticketTable)
      .set({ status: 'CLOSED', closedAt: new Date() })
      .where(eq(ticketTable.id, filed.id));

    const refused = await start(owner, ticketUploads(filed), 'x.png', 'image/png', 256);
    expect(refused.statusCode).toBe(409);
    expect(refused.json<{ message: string }>().message).toBe('This chamado is closed');
    // An upload started before closing is discarded on confirmation.
    expect((await owner.post(`/api/attachments/${late.attachment.id}/complete`)).statusCode).toBe(
      409,
    );
    expect((await download(owner, id)).statusCode).toBe(200);
    expect(storedFiles()).toHaveLength(1);
  });

  it('expires unconfirmed uploads and sweeps them away', async () => {
    const owner = await anonymousConsumer();
    const filed = await openTicket(owner.id!, sector);
    const started = (
      await start(owner, ticketUploads(filed), 'a.png', 'image/png', 256)
    ).json<CreateUploadResponse>();
    expect((await put(started.upload, png(256))).statusCode).toBe(200);

    await harness.db
      .update(attachment)
      .set({ uploadExpiresAt: new Date(Date.now() - 1000) })
      .where(eq(attachment.id, started.attachment.id));
    expect(
      (await owner.post(`/api/attachments/${started.attachment.id}/complete`)).statusCode,
    ).toBe(409);

    expect(await sweepExpiredUploads(harness.app)).toBe(1);
    expect(await harness.db.$count(attachment)).toBe(0);
    expect(storedFiles()).toHaveLength(0);
    // An expired reservation no longer holds room.
    expect((await start(owner, ticketUploads(filed), 'b.png', 'image/png', 256)).statusCode).toBe(
      201,
    );
  });

  it('answers an unknown attachment as missing', async () => {
    const owner = await anonymousConsumer();
    expect((await owner.post(`/api/attachments/${randomUUID()}/complete`)).statusCode).toBe(404);
    expect((await owner.get(`/api/attachments/${randomUUID()}/content`)).statusCode).toBe(404);
  });
});
