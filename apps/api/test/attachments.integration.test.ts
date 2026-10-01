import { readdirSync } from 'node:fs';
import path from 'node:path';

import { eq } from 'drizzle-orm';
import type { LightMyRequestResponse } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { Category, Message, Sector, Ticket } from '../src/db/schema';
import { conversation, ticket as ticketTable } from '../src/db/schema';
import {
  insertCategory,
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
  type Part,
  clearDatabase,
  clearStorage,
  multipart,
  startHarness,
} from './support/harness';

const MAX_FILE_BYTES = 64 * 1024;

/**
 * Uploads and downloads through the HTTP contract, against real PostgreSQL,
 * Redis sessions and the local store. Consumers are real anonymous accounts
 * signed in through the API, so the owner check runs against the principal a
 * Redis session actually restores.
 *
 * The harness shrinks the limits to 64KB a file, three files and 100KB a chamado.
 */
describe('attachments', () => {
  let harness: Harness;
  let sector: Sector;
  let otherSector: Sector;
  let category: Category;
  const browsers: Browser[] = [];

  const ticketUploads = (owner: Ticket) => `/api/tickets/${owner.id}/attachments`;
  const messageUploads = (owner: Message) => `/api/messages/${owner.id}/attachments`;

  function upload(
    from: Browser,
    url: string,
    filename: string,
    declaredType: string,
    content: Buffer,
    withCsrf = true,
  ): Promise<LightMyRequestResponse> {
    return send(
      from,
      url,
      [{ name: 'file', filename, contentType: declaredType, content }],
      withCsrf,
    );
  }

  function send(from: Browser, url: string, parts: Part[], withCsrf = true) {
    const body = multipart(parts);
    return from.send({ method: 'POST', url, ...body }, withCsrf);
  }

  async function uploadedId(owner: Browser, to: Ticket, content: Buffer): Promise<string> {
    const response = await upload(owner, ticketUploads(to), 'arquivo.png', 'image/png', content);
    expect(response.statusCode).toBe(201);
    return response.json<{ id: string }>().id;
  }

  async function anonymousConsumer(): Promise<Browser> {
    const signedIn = new Browser(harness.app);
    browsers.push(signedIn);
    await signedIn.csrf();
    const created = await signedIn.post('/api/auth/anonymous');
    expect(created.statusCode).toBe(201);
    signedIn.id = created.json<{ account: { id: string } }>().account.id;
    // Signing in rotates the token.
    await signedIn.csrf();
    return signedIn;
  }

  async function staff(
    code: 'MEDIATOR' | 'MANAGER' | 'ADMIN',
    worksIn: Sector | null,
    cpf: string,
  ) {
    const employee = await insertEmployee(harness.db, { cpf, code, sectorId: worksIn?.id ?? null });
    const signedIn = new Browser(harness.app);
    browsers.push(signedIn);
    expect((await signedIn.get(`/__test/sign-in/employee/${employee.id}`)).statusCode).toBe(204);
    await signedIn.csrf();
    signedIn.id = employee.id;
    return signedIn;
  }

  function openTicket(consumerId: string, routedTo: Sector, assigneeId: string | null = null) {
    return insertTicket(harness.db, {
      consumerId,
      categoryId: category.id,
      problem: 'Cobrado duas vezes',
      status: 'IN_SERVICE',
      sectorId: routedTo.id,
      assigneeId,
    });
  }

  function storedFiles(): string[] {
    return readdirSync(path.join(harness.storage.root, 'tickets'), {
      recursive: true,
      withFileTypes: true,
    })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name);
  }

  beforeAll(async () => {
    harness = await startHarness();
  });

  beforeEach(async () => {
    await clearDatabase(harness.db);
    clearStorage(harness.storage);
    sector = await insertSector(harness.db, 'Atendimento');
    otherSector = await insertSector(harness.db, 'Ouvidoria');
    category = await insertCategory(harness.db, 'Cobrança indevida');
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

  it('gives the owner back exactly what they uploaded, under headers that keep it inert', async () => {
    const owner = await anonymousConsumer();
    const filed = await openTicket(owner.id!, sector);
    const image = png(2048);

    const created = await upload(
      owner,
      ticketUploads(filed),
      '../../tmp/foto‮gnp.exe',
      'application/x-msdownload',
      image,
    );
    expect(created.statusCode).toBe(201);
    const body = created.json<Record<string, unknown>>();
    expect(body).toMatchObject({
      ticketId: filed.id,
      messageId: null,
      filename: 'fotognp.exe.png',
      contentType: 'image/png',
      sizeBytes: image.length,
      sha256: sha256(image),
      uploadedByKind: 'CONSUMER',
    });
    expect(body).not.toHaveProperty('storageKey');
    const id = body['id'] as string;
    expect(created.headers['location']).toBe(`/api/attachments/${id}`);

    const download = await owner.get(`/api/attachments/${id}/content`);
    expect(download.statusCode).toBe(200);
    expect(download.headers['content-type']).toBe('image/png');
    expect(download.headers['content-length']).toBe(String(image.length));
    expect(download.headers['x-content-type-options']).toBe('nosniff');
    expect(download.headers['content-security-policy']).toBe("default-src 'none'; sandbox");
    expect(download.headers['content-disposition']).toMatch(/^attachment;/);
    expect(download.headers['content-disposition']).toContain('fotognp.exe.png');
    expect(download.headers['cache-control']).toContain('no-store');
    expect(download.rawPayload).toStrictEqual(image);

    const listed = await owner.get(`/api/tickets/${filed.id}/attachments`);
    expect(listed.statusCode).toBe(200);
    expect(listed.json<{ id: string }[]>().map((file) => file.id)).toStrictEqual([id]);
    const metadata = await owner.get(`/api/attachments/${id}`);
    expect(metadata.json()).toMatchObject({ filename: 'fotognp.exe.png' });

    // The key is built from identifiers; nothing the client named reaches disk.
    expect(await harness.storage.exists(`tickets/${filed.id}/${id}`)).toBe(true);
    expect(storedFiles()).toHaveLength(1);
  });

  it('judges the type by the bytes, not by what the client declared', async () => {
    const owner = await anonymousConsumer();
    const filed = await openTicket(owner.id!, sector);

    const html = await upload(
      owner,
      ticketUploads(filed),
      'foto.png',
      'image/png',
      Buffer.from('<html><script>alert(1)</script></html>'),
    );
    expect(html.statusCode).toBe(415);
    expect(html.json<{ message: string }>().message).toBe('This file type is not accepted');
    const svg = await upload(
      owner,
      ticketUploads(filed),
      'desenho.svg',
      'image/svg+xml',
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
    );
    expect(svg.statusCode).toBe(415);

    const disguised = await upload(owner, ticketUploads(filed), 'foto.png', 'image/png', pdf(512));
    expect(disguised.statusCode).toBe(201);
    expect(disguised.json()).toMatchObject({
      contentType: 'application/pdf',
      filename: 'foto.png.pdf',
    });

    expect(storedFiles()).toHaveLength(1);
  });

  it('tells someone who cannot read the chamado that nothing exists', async () => {
    const owner = await anonymousConsumer();
    const filed = await openTicket(owner.id!, sector);
    const id = await uploadedId(owner, filed, png(256));
    const stranger = await anonymousConsumer();

    expect((await stranger.get(`/api/attachments/${id}/content`)).statusCode).toBe(404);
    const metadata = await stranger.get(`/api/attachments/${id}`);
    expect(metadata.statusCode).toBe(404);
    expect(metadata.json<{ message: string }>().message).toBe('Attachment not found');
    expect((await stranger.get(`/api/tickets/${filed.id}/attachments`)).statusCode).toBe(404);
    expect(
      (await upload(stranger, ticketUploads(filed), 'x.png', 'image/png', png(256))).statusCode,
    ).toBe(404);
    expect((await stranger.get(`/api/attachments/${crypto.randomUUID()}/content`)).statusCode).toBe(
      404,
    );

    expect((await new Browser(harness.app).get(`/api/attachments/${id}/content`)).statusCode).toBe(
      401,
    );
    expect(
      (await upload(owner, ticketUploads(filed), 'x.png', 'image/png', png(256), false)).statusCode,
    ).toBe(403);
    expect(storedFiles()).toHaveLength(1);
  });

  it('lets staff read by assignment or by scope, and not file on the consumer’s behalf', async () => {
    const owner = await anonymousConsumer();
    const assigned = await staff('MEDIATOR', sector, '52998224725');
    const colleague = await staff('MEDIATOR', sector, '11144477735');
    const manager = await staff('MANAGER', sector, '39053344705');
    const elsewhere = await staff('MANAGER', otherSector, '15350946056');
    const admin = await staff('ADMIN', null, '71428793860');
    const filed = await openTicket(owner.id!, sector, assigned.id ?? null);
    const content = `/api/attachments/${await uploadedId(owner, filed, png(256))}/content`;

    expect((await assigned.get(content)).statusCode).toBe(200);
    expect((await manager.get(content)).statusCode).toBe(200);
    expect((await admin.get(content)).statusCode).toBe(200);
    expect((await colleague.get(content)).statusCode).toBe(404);
    expect((await elsewhere.get(content)).statusCode).toBe(404);

    expect(
      (await upload(assigned, ticketUploads(filed), 'x.png', 'image/png', png(256))).statusCode,
    ).toBe(403);
  });

  it('attaches files in a conversation to the message their author wrote', async () => {
    const owner = await anonymousConsumer();
    const mediator = await staff('MEDIATOR', sector, '52998224725');
    const filed = await openTicket(owner.id!, sector, mediator.id ?? null);
    const thread = await insertConversation(harness.db, filed.id, 'ATTENDANCE');
    const consumerReply = await insertMessage(harness.db, thread.id, 'CONSUMER', owner.id!);
    const staffReply = await insertMessage(harness.db, thread.id, 'EMPLOYEE', mediator.id ?? null);

    const sent = await upload(
      owner,
      messageUploads(consumerReply),
      'recibo.pdf',
      'application/pdf',
      pdf(1024),
    );
    expect(sent.statusCode).toBe(201);
    expect(sent.json()).toMatchObject({ ticketId: null, messageId: consumerReply.id });
    const answered = await upload(
      mediator,
      messageUploads(staffReply),
      'resposta.pdf',
      'application/pdf',
      pdf(1024),
    );
    expect(answered.statusCode).toBe(201);
    expect(answered.json()).toMatchObject({ uploadedByKind: 'EMPLOYEE' });

    // Neither side attaches to what the other wrote.
    expect(
      (await upload(owner, messageUploads(staffReply), 'x.pdf', 'application/pdf', pdf(64)))
        .statusCode,
    ).toBe(403);
    expect(
      (await upload(mediator, messageUploads(consumerReply), 'x.pdf', 'application/pdf', pdf(64)))
        .statusCode,
    ).toBe(403);

    const sentId = sent.json<{ id: string }>().id;
    const listed = await owner.get(`/api/messages/${consumerReply.id}/attachments`);
    expect(listed.json<{ id: string }[]>().map((file) => file.id)).toStrictEqual([sentId]);
    // Message files are not filed with the chamado itself.
    expect((await owner.get(`/api/tickets/${filed.id}/attachments`)).json()).toStrictEqual([]);
    expect((await owner.get(`/api/attachments/${sentId}/content`)).statusCode).toBe(200);

    const stranger = await anonymousConsumer();
    expect((await stranger.get(`/api/messages/${consumerReply.id}/attachments`)).statusCode).toBe(
      404,
    );

    await harness.db
      .update(conversation)
      .set({ closedAt: new Date() })
      .where(eq(conversation.id, thread.id));
    const closed = await upload(
      owner,
      messageUploads(consumerReply),
      'x.pdf',
      'application/pdf',
      pdf(64),
    );
    expect(closed.statusCode).toBe(409);
    expect(closed.json<{ message: string }>().message).toBe('This conversation is closed');
  });

  it('refuses a file over the size limit, an empty one and a request without one', async () => {
    const owner = await anonymousConsumer();
    const filed = await openTicket(owner.id!, sector);

    expect(
      (
        await upload(
          owner,
          ticketUploads(filed),
          'grande.png',
          'image/png',
          png(MAX_FILE_BYTES + 1),
        )
      ).statusCode,
    ).toBe(413);
    // Far past the limit, the transport stops reading before the service sees it.
    expect(
      (
        await upload(
          owner,
          ticketUploads(filed),
          'enorme.png',
          'image/png',
          png(MAX_FILE_BYTES * 4),
        )
      ).statusCode,
    ).toBe(413);
    expect(
      (await upload(owner, ticketUploads(filed), 'vazio.png', 'image/png', Buffer.alloc(0)))
        .statusCode,
    ).toBe(400);

    const missing = await send(owner, ticketUploads(filed), [
      { name: 'note', content: 'sem arquivo' },
    ]);
    expect(missing.statusCode).toBe(400);
    expect(missing.json()).toStrictEqual({
      message: 'Request validation failed',
      fieldErrors: { file: 'is required' },
    });
    const notMultipart = await owner.post(ticketUploads(filed), { file: 'x' });
    expect(notMultipart.statusCode).toBe(400);

    expect(
      (await upload(owner, ticketUploads(filed), 'cabe.png', 'image/png', png(MAX_FILE_BYTES)))
        .statusCode,
    ).toBe(201);
    expect(storedFiles()).toHaveLength(1);
  });

  it('limits the files a chamado holds, counting those sent in its conversations', async () => {
    const owner = await anonymousConsumer();
    const filed = await openTicket(owner.id!, sector);
    const thread = await insertConversation(harness.db, filed.id, 'ATTENDANCE');
    const reply = await insertMessage(harness.db, thread.id, 'CONSUMER', owner.id!);

    await uploadedId(owner, filed, png(1024));
    await uploadedId(owner, filed, png(1024));
    expect(
      (await upload(owner, messageUploads(reply), '3.png', 'image/png', png(1024))).statusCode,
    ).toBe(201);

    const fourth = await upload(owner, ticketUploads(filed), '4.png', 'image/png', png(1024));
    expect(fourth.statusCode).toBe(409);
    expect(fourth.json<{ message: string }>().message).toBe('A chamado may hold at most 3 files');
    expect(
      (await upload(owner, messageUploads(reply), '4.png', 'image/png', png(1024))).statusCode,
    ).toBe(409);

    expect(storedFiles()).toHaveLength(3);
  });

  it('limits the bytes a chamado holds', async () => {
    const owner = await anonymousConsumer();
    const filed = await openTicket(owner.id!, sector);

    await uploadedId(owner, filed, png(60 * 1024));
    const over = await upload(owner, ticketUploads(filed), '2.png', 'image/png', png(60 * 1024));
    expect(over.statusCode).toBe(409);
    expect(over.json<{ message: string }>().message).toBe(
      'A chamado may hold at most 102400 bytes of files',
    );
    expect(
      (await upload(owner, ticketUploads(filed), '2.png', 'image/png', png(40 * 1024))).statusCode,
    ).toBe(201);

    expect(storedFiles()).toHaveLength(2);
  });

  it('lets no two concurrent uploads overshoot the per-chamado limit', async () => {
    const owner = await anonymousConsumer();
    const filed = await openTicket(owner.id!, sector);

    const responses = await Promise.all(
      Array.from({ length: 6 }, (_, index) =>
        upload(owner, ticketUploads(filed), `${index}.png`, 'image/png', png(1024)),
      ),
    );

    expect(responses.filter((response) => response.statusCode === 201)).toHaveLength(3);
    expect(responses.filter((response) => response.statusCode === 409)).toHaveLength(3);
    // Refused uploads leave nothing behind.
    expect(storedFiles()).toHaveLength(3);
  });

  it('accepts no files on a closed chamado, whose files stay readable', async () => {
    const owner = await anonymousConsumer();
    const filed = await openTicket(owner.id!, sector);
    const id = await uploadedId(owner, filed, png(256));

    await harness.db
      .update(ticketTable)
      .set({ status: 'CLOSED', closedAt: new Date() })
      .where(eq(ticketTable.id, filed.id));

    const late = await upload(owner, ticketUploads(filed), 'tarde.png', 'image/png', png(256));
    expect(late.statusCode).toBe(409);
    expect(late.json<{ message: string }>().message).toBe('This chamado is closed');
    expect((await owner.get(`/api/attachments/${id}/content`)).statusCode).toBe(200);
  });

  it('answers a malformed id as a validation error, not a server error', async () => {
    const owner = await anonymousConsumer();

    const response = await owner.get('/api/attachments/not-a-uuid');
    expect(response.statusCode).toBe(400);
    expect(response.json<{ fieldErrors: Record<string, string> }>().fieldErrors).toHaveProperty(
      'attachmentId',
    );
  });
});
