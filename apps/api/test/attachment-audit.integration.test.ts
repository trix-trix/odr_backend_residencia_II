import { Writable } from 'node:stream';

import type { CreateUploadResponse } from '@residencia/contracts';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  insertCategory,
  insertConversation,
  insertMessage,
  insertSector,
  insertTicket,
  png,
} from './support/fixtures';
import { Browser, type Harness, clearDatabase, startHarness } from './support/harness';

type Line = Record<string, unknown>;

/** What the attachment audit and the error plugin write, with nothing sensitive in it. */
describe('attachment audit log', () => {
  let harness: Harness;
  const output: string[] = [];
  const browsers: Browser[] = [];
  const FILENAME = 'segredo-da-fatura.png';

  const lines = (): Line[] =>
    output
      .join('')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Line);
  const audit = () => lines().filter((line) => line['audit'] === 'attachment');

  beforeAll(async () => {
    const stream = new Writable({
      write(chunk: Buffer, _encoding, done) {
        output.push(chunk.toString());
        done();
      },
    });
    harness = await startHarness({}, { logger: { level: 'info', stream } });
  });

  beforeEach(async () => {
    await harness.reset();
    output.length = 0;
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    const ids = browsers.splice(0).flatMap((used) => used.sessionIds);
    if (ids.length > 0) {
      await harness.redis.del(ids.map((id) => harness.sessionKey(id)));
    }
  });

  afterAll(async () => {
    await clearDatabase(harness.db);
    await harness.close();
  });

  async function filedTicket() {
    const browser = harness.browser();
    browsers.push(browser);
    await browser.csrf();
    const created = await browser.post('/api/auth/anonymous');
    const consumerId = created.json<{ account: { id: string } }>().account.id;
    await browser.csrf();
    const sector = await insertSector(harness.db, harness.company.id, 'Atendimento');
    const category = await insertCategory(harness.db, harness.company.id, 'Cobrança');
    const ticket = await insertTicket(harness.db, {
      companyId: harness.company.id,
      consumerId,
      categoryId: category.id,
      status: 'IN_SERVICE',
      sectorId: sector.id,
      assigneeId: null,
    });
    return { browser, ticket };
  }

  async function confirmedUpload() {
    const { browser, ticket } = await filedTicket();
    const content = png(2048);
    const started = await browser.post(`/api/tickets/${ticket.id}/attachments`, {
      filename: FILENAME,
      contentType: 'image/png',
      size: content.length,
    });
    const { attachment, upload } = started.json<CreateUploadResponse>();
    const put = await harness.app.inject({
      method: 'PUT',
      url: upload.url,
      headers: upload.headers,
      payload: content,
    });
    expect(put.statusCode).toBe(200);
    const done = await browser.post(`/api/attachments/${attachment.id}/complete`);
    expect(done.statusCode, done.body).toBe(200);
    return { browser, ticket, attachment, size: content.length };
  }

  it('logs one uploaded event with ids and size, and no filename or key', async () => {
    const { ticket, attachment, size } = await confirmedUpload();

    expect(audit()).toStrictEqual([
      expect.objectContaining({
        msg: 'attachment uploaded',
        action: 'upload',
        result: 'CREATED',
        companyId: harness.company.id,
        ticketId: ticket.id,
        attachmentId: attachment.id,
        actorKind: 'CONSUMER',
        sizeBytes: size,
      }),
    ]);
    // Request URLs legitimately say /api/tickets/, so look for the storage key's own shape.
    const text = JSON.stringify(audit());
    expect(text).not.toContain(FILENAME);
    expect(text).not.toContain('segredo');
    expect(text).not.toContain('companies/');
    expect(text).not.toContain(`tickets/${ticket.id}/`);
  });

  it('logs a download when the URL is issued', async () => {
    const { browser, attachment, size } = await confirmedUpload();
    output.length = 0;

    const redirect = await browser.get(`/api/attachments/${attachment.id}/content`);
    expect(redirect.statusCode).toBe(302);

    expect(audit()).toStrictEqual([
      expect.objectContaining({
        msg: 'attachment downloaded',
        action: 'download',
        result: 'OK',
        attachmentId: attachment.id,
        actorKind: 'CONSUMER',
        sizeBytes: size,
      }),
    ]);
    const text = output.join('');
    expect(text).not.toContain(FILENAME);
    expect(text).not.toContain('signature');
    expect(text).not.toContain('companies/');
  });

  it('logs a rejected upload with its status and error class only', async () => {
    const { browser, ticket } = await filedTicket();

    const wrongType = await browser.post(`/api/tickets/${ticket.id}/attachments`, {
      filename: FILENAME,
      contentType: 'application/x-msdownload',
      size: 10,
    });
    expect(wrongType.statusCode).toBe(415);
    const tooLarge = await browser.post(`/api/tickets/${ticket.id}/attachments`, {
      filename: FILENAME,
      contentType: 'image/png',
      size: 10 * 1024 * 1024,
    });
    expect(tooLarge.statusCode).toBe(413);

    const entries = audit();
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      action: 'upload',
      result: 'REJECTED',
      statusCode: 415,
      reason: expect.stringMatching(/Error$/) as string,
      ticketId: ticket.id,
      attachmentId: null,
      sizeBytes: 10,
      actorKind: 'CONSUMER',
    });
    expect(entries[1]).toMatchObject({ statusCode: 413 });
    const text = output.join('');
    expect(text).not.toContain(FILENAME);
    expect(text).not.toContain('not accepted');
  });

  it('logs a rejected download of a file that does not exist', async () => {
    const { browser } = await filedTicket();
    const missing = '6f1c0f0e-0000-4000-8000-000000000001';

    expect((await browser.get(`/api/attachments/${missing}/content`)).statusCode).toBe(404);

    expect(audit()).toStrictEqual([
      expect.objectContaining({
        action: 'download',
        result: 'REJECTED',
        statusCode: 404,
        attachmentId: missing,
      }),
    ]);
  });

  it('logs a storage failure by class names, with no key, bucket or message', async () => {
    const { browser, attachment } = await confirmedUpload();
    output.length = 0;
    vi.spyOn(harness.storage, 'downloadUrl').mockRejectedValue(
      new Error('NoSuchBucket residencia-secret-bucket companies/abc/tickets/def/ghi'),
    );

    const response = await browser.get(`/api/attachments/${attachment.id}/content`);
    expect(response.statusCode).toBe(500);
    expect(response.json()).toMatchObject({ message: 'Internal server error' });

    const text = output.join('');
    expect(text).not.toContain('residencia-secret-bucket');
    expect(text).not.toContain('NoSuchBucket');
    expect(text).not.toContain('companies/abc');
    expect(lines().find((line) => line['msg'] === 'Unhandled error')).toMatchObject({
      err: { message: 'Storage downloadUrl failed (Error)' },
    });
    expect(audit()).toStrictEqual([
      expect.objectContaining({ result: 'REJECTED', statusCode: 500, reason: 'StorageFailure' }),
    ]);
  });

  it('logs uploaded once: confirming again is not another upload', async () => {
    const { browser, attachment } = await confirmedUpload();
    output.length = 0;

    const again = await browser.post(`/api/attachments/${attachment.id}/complete`);
    expect(again.statusCode).toBe(200);
    expect(again.json()).toMatchObject({ id: attachment.id });
    expect(audit()).toStrictEqual([]);
  });

  it('names the chamado for a file on a message, on upload, download and rejection', async () => {
    const { browser, ticket } = await filedTicket();
    const consumerId = ticket.consumerId;
    const conversation = await insertConversation(
      harness.db,
      harness.company.id,
      ticket.id,
      'ATTENDANCE',
    );
    const sent = await insertMessage(
      harness.db,
      harness.company.id,
      conversation.id,
      'CONSUMER',
      consumerId,
    );
    const content = png(1024);
    const started = await browser.post(`/api/messages/${sent.id}/attachments`, {
      filename: FILENAME,
      contentType: 'image/png',
      size: content.length,
    });
    expect(started.statusCode, started.body).toBe(201);
    const { attachment, upload } = started.json<CreateUploadResponse>();
    await harness.app.inject({
      method: 'PUT',
      url: upload.url,
      headers: upload.headers,
      payload: content,
    });
    expect((await browser.post(`/api/attachments/${attachment.id}/complete`)).statusCode).toBe(200);
    expect((await browser.get(`/api/attachments/${attachment.id}/content`)).statusCode).toBe(302);
    const rejected = await browser.post(`/api/messages/${sent.id}/attachments`, {
      filename: FILENAME,
      contentType: 'application/x-msdownload',
      size: 10,
    });
    expect(rejected.statusCode).toBe(415);

    const entries = audit();
    expect(entries).toHaveLength(3);
    for (const entry of entries) {
      expect(entry).toMatchObject({ ticketId: ticket.id });
    }
  });

  it('does not log the local storage token in request URLs', async () => {
    const { attachment, browser } = await confirmedUpload();
    const download = await browser.get(`/api/attachments/${attachment.id}/content`);
    const location = download.headers['location'] as string;
    const token = new URL(location, 'http://x').searchParams.get('token')!;
    output.length = 0;

    const fetched = await harness.app.inject({ method: 'GET', url: location });
    expect(fetched.statusCode).toBe(200);

    const incoming = lines().find((line) => line['msg'] === 'incoming request');
    expect(incoming).toMatchObject({
      req: { method: 'GET', url: '/api/storage/local?token=<redacted>' },
    });
    expect(output.join('')).not.toContain(token);
    expect(output.join('')).not.toContain(token.split('.')[0]);
  });
});
