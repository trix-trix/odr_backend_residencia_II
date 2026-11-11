import { randomUUID } from 'node:crypto';

import { httpErrors } from '@fastify/sensible';
import type { CreateUploadRequest } from '@residencia/contracts';
import { and, asc, count, eq, gt, inArray, or, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';

import { type Executor, type Transaction, withCompany } from '../../db';
import {
  type Attachment,
  type Ticket,
  attachment,
  conversation,
  message,
  ticket,
} from '../../db/schema';
import type { UploadTarget } from '../../storage/types';
import { type Account, can } from '../auth/account';
import { canReadTicket } from '../tickets/access';
import { sanitizeFilename } from './filename';
import { SNIFF_LENGTH, mediaTypeFor, sniff } from './media-type';

// Files go straight from the client to storage. The API reserves room and signs
// a URL (start), then checks what arrived before anyone else can see it
// (complete). Reading follows the chamado: whoever may read it reads its files,
// and anyone else is told they do not exist.

type Deps = Pick<FastifyInstance, 'db' | 'storage' | 'config'> & { companyId: string };

// Each database step runs in its own company-scoped transaction, as the statements did before
// they were secured. Storage calls stay outside them, and so do the steps that must persist
// when an error is then reported: a throw inside withCompany rolls everything back.
const scoped = <T>(deps: Deps, fn: (tx: Transaction) => Promise<T>) =>
  withCompany(deps.db, deps.companyId, fn);

const notFound = () => httpErrors.notFound('Attachment not found');
const closedTicket = () => httpErrors.conflict('This chamado is closed');

async function readableTicket(db: Executor, account: Account, ticketId: string) {
  const [found] = await db.select().from(ticket).where(eq(ticket.id, ticketId));
  if (!found || !canReadTicket(account, found)) {
    throw httpErrors.notFound('Chamado not found');
  }
  return found;
}

async function readableMessage(db: Executor, account: Account, messageId: string) {
  const [found] = await db
    .select({ message, conversation, ticket })
    .from(message)
    .innerJoin(conversation, eq(conversation.id, message.conversationId))
    .innerJoin(ticket, eq(ticket.id, conversation.ticketId))
    .where(eq(message.id, messageId));
  if (!found || !canReadTicket(account, found.ticket)) {
    throw httpErrors.notFound('Message not found');
  }
  return found;
}

/** Counts every file on the chamado, its messages' included, and live reservations. */
async function requireRoom(deps: Deps, tx: Executor, ticketId: string, incomingBytes: number) {
  const { maxFilesPerTicket, maxBytesPerTicket } = deps.config.attachments;
  const messagesOnTicket = tx
    .select({ id: message.id })
    .from(message)
    .innerJoin(conversation, eq(conversation.id, message.conversationId))
    .where(eq(conversation.ticketId, ticketId));
  const [held] = await tx
    .select({ files: count(), bytes: sql<string>`COALESCE(SUM(${attachment.sizeBytes}), 0)` })
    .from(attachment)
    .where(
      and(
        or(eq(attachment.ticketId, ticketId), inArray(attachment.messageId, messagesOnTicket)),
        or(eq(attachment.status, 'READY'), gt(attachment.uploadExpiresAt, new Date())),
      ),
    );
  if ((held?.files ?? 0) >= maxFilesPerTicket) {
    throw httpErrors.conflict(`A chamado may hold at most ${maxFilesPerTicket} files`);
  }
  if (Number(held?.bytes ?? 0) + incomingBytes > maxBytesPerTicket) {
    throw httpErrors.conflict(`A chamado may hold at most ${maxBytesPerTicket} bytes of files`);
  }
}

/** Reserves room under a lock on the chamado, so concurrent uploads cannot overshoot. */
async function reserve(
  deps: Deps,
  account: Account,
  owner: { ticketId: string; messageId: string | null },
  file: CreateUploadRequest,
): Promise<{ attachment: Attachment; upload: UploadTarget }> {
  const { allowedTypes, maxFileBytes, uploadUrlTtlSeconds } = deps.config.attachments;
  const type = mediaTypeFor(file.contentType);
  if (!type || !allowedTypes.has(type)) {
    throw httpErrors.unsupportedMediaType('This file type is not accepted');
  }
  if (file.size > maxFileBytes) {
    throw httpErrors.payloadTooLarge(`A file may not exceed ${maxFileBytes} bytes`);
  }

  const id = randomUUID();
  // Prefixed with the company, so a bucket listing or a storage policy can tell them apart.
  const storageKey = `companies/${deps.companyId}/tickets/${owner.ticketId}/${id}`;
  const now = new Date();
  const created = await scoped(deps, async (tx) => {
    const [locked] = await tx
      .select()
      .from(ticket)
      .where(eq(ticket.id, owner.ticketId))
      .for('update');
    if (!locked) {
      throw httpErrors.notFound('Chamado not found');
    }
    if (locked.status === 'CLOSED') {
      throw closedTicket();
    }
    await requireRoom(deps, tx, owner.ticketId, file.size);
    const [row] = await tx
      .insert(attachment)
      .values({
        id,
        version: 0,
        companyId: deps.companyId,
        ticketId: owner.messageId === null ? owner.ticketId : null,
        messageId: owner.messageId,
        status: 'PENDING',
        uploadExpiresAt: new Date(now.getTime() + uploadUrlTtlSeconds * 1000),
        storageKey,
        filename: sanitizeFilename(file.filename, type),
        contentType: type.mimeType,
        sizeBytes: file.size,
        uploadedByKind: account.kind,
        uploadedById: account.id,
        uploadedAt: now,
      })
      .returning();
    return row;
  });
  if (!created) {
    throw new Error('Attachment insert returned no row');
  }
  const upload = await deps.storage.uploadUrl(
    storageKey,
    { contentType: type.mimeType, size: file.size },
    uploadUrlTtlSeconds,
  );
  return { attachment: created, upload };
}

/** "Anexar mídia": only the consumer who filed the chamado, while it is open. */
export async function startTicketUpload(
  deps: Deps,
  account: Account,
  ticketId: string,
  file: CreateUploadRequest,
) {
  const found = await scoped(deps, (tx) => readableTicket(tx, account, ticketId));
  if (account.kind !== 'CONSUMER' || !can(account, 'TICKET_SUBMIT')) {
    throw httpErrors.forbidden(
      'Only the consumer who filed a chamado attaches files to it; staff attach to a message',
    );
  }
  if (found.status === 'CLOSED') {
    throw closedTicket();
  }
  return reserve(deps, account, { ticketId: found.id, messageId: null }, file);
}

/** A file sent with a message, only by that message's author, while its thread is open. */
export async function startMessageUpload(
  deps: Deps,
  account: Account,
  messageId: string,
  file: CreateUploadRequest,
) {
  const found = await scoped(deps, (tx) => readableMessage(tx, account, messageId));
  if (found.message.authorKind !== account.kind || found.message.authorId !== account.id) {
    throw httpErrors.forbidden("Only a message's author attaches files to it");
  }
  if (!can(account, account.kind === 'CONSUMER' ? 'TICKET_REPLY' : 'TICKET_RESPOND')) {
    throw httpErrors.forbidden('This account may not reply on a chamado');
  }
  if (found.conversation.closedAt !== null) {
    throw httpErrors.conflict('This conversation is closed');
  }
  if (found.ticket.status === 'CLOSED') {
    throw closedTicket();
  }
  return reserve(deps, account, { ticketId: found.ticket.id, messageId: found.message.id }, file);
}

/**
 * Checks what arrived against what was reserved: present, the declared size,
 * and bytes that really are the declared type. Anything else is deleted along
 * with the reservation. Safe to repeat once it succeeded:
 * `created` is true only for the call that made the file ready.
 */
export async function completeUpload(deps: Deps, account: Account, attachmentId: string) {
  const { storage } = deps;
  const [found] = await scoped(deps, (tx) =>
    tx.select().from(attachment).where(eq(attachment.id, attachmentId)),
  );
  if (found?.status === 'READY') {
    return { ...(await readAttachment(deps, account, attachmentId)), created: false };
  }
  // A pending upload exists only for whoever started it.
  if (!found || found.uploadedByKind !== account.kind || found.uploadedById !== account.id) {
    throw notFound();
  }
  if (found.uploadExpiresAt !== null && found.uploadExpiresAt < new Date()) {
    throw httpErrors.conflict('The upload URL has expired; start the upload again');
  }
  const stored = await storage.stat(found.storageKey);
  if (!stored) {
    throw httpErrors.conflict('The file has not been uploaded yet');
  }

  const discard = async (error: Error) => {
    await storage.remove(found.storageKey);
    await scoped(deps, (tx) =>
      tx
        .delete(attachment)
        .where(and(eq(attachment.id, found.id), eq(attachment.status, 'PENDING'))),
    );
    return error;
  };
  if (stored.size !== found.sizeBytes) {
    throw await discard(httpErrors.badRequest('The uploaded file is not the size declared'));
  }
  const recognised = sniff(await storage.readStart(found.storageKey, SNIFF_LENGTH));
  if (recognised?.mimeType !== found.contentType) {
    throw await discard(httpErrors.unsupportedMediaType('This file type is not accepted'));
  }
  const owner = await scoped(deps, (tx) => ownerTicket(tx, found));
  if (owner?.status === 'CLOSED') {
    throw await discard(closedTicket());
  }

  const [ready] = await scoped(deps, (tx) =>
    tx
      .update(attachment)
      .set({
        status: 'READY',
        uploadExpiresAt: null,
        uploadedAt: new Date(),
        version: sql`${attachment.version} + 1`,
      })
      .where(and(eq(attachment.id, found.id), eq(attachment.status, 'PENDING')))
      .returning(),
  );
  if (!ready) {
    // Swept or completed concurrently.
    return { ...(await readAttachment(deps, account, attachmentId)), created: false };
  }
  return { file: ready, ticketId: owner?.id ?? null, created: true };
}

async function ownerTicket(db: Executor, file: Attachment): Promise<Ticket | undefined> {
  if (file.ticketId) {
    return (await db.select().from(ticket).where(eq(ticket.id, file.ticketId)))[0];
  }
  const [found] = await db
    .select({ ticket })
    .from(message)
    .innerJoin(conversation, eq(conversation.id, message.conversationId))
    .innerJoin(ticket, eq(ticket.id, conversation.ticketId))
    .where(eq(message.id, file.messageId ?? ''));
  return found?.ticket;
}

/** Confirmed files filed with the chamado itself, oldest first. */
export async function listTicketAttachments(deps: Deps, account: Account, ticketId: string) {
  return scoped(deps, async (tx) => {
    const found = await readableTicket(tx, account, ticketId);
    return tx
      .select()
      .from(attachment)
      .where(and(eq(attachment.ticketId, found.id), eq(attachment.status, 'READY')))
      .orderBy(asc(attachment.uploadedAt));
  });
}

export async function listMessageAttachments(deps: Deps, account: Account, messageId: string) {
  return scoped(deps, async (tx) => {
    const found = await readableMessage(tx, account, messageId);
    return tx
      .select()
      .from(attachment)
      .where(and(eq(attachment.messageId, found.message.id), eq(attachment.status, 'READY')))
      .orderBy(asc(attachment.uploadedAt));
  });
}

/** The file and the id of the chamado it belongs to, directly or through its message. */
async function readAttachment(deps: Deps, account: Account, attachmentId: string) {
  return scoped(deps, async (tx) => {
    const [found] = await tx.select().from(attachment).where(eq(attachment.id, attachmentId));
    const owner = found?.status === 'READY' ? await ownerTicket(tx, found) : undefined;
    if (!found || !owner || !canReadTicket(account, owner)) {
      throw notFound();
    }
    return { file: found, ticketId: owner.id };
  });
}

export async function getAttachment(deps: Deps, account: Account, attachmentId: string) {
  return (await readAttachment(deps, account, attachmentId)).file;
}

/** For the audit log only: no access check, so never return it to a caller. */
export async function ticketIdOfMessage(deps: Deps, messageId: string) {
  return scoped(deps, async (tx) => {
    const [found] = await tx
      .select({ id: conversation.ticketId })
      .from(message)
      .innerJoin(conversation, eq(conversation.id, message.conversationId))
      .where(eq(message.id, messageId));
    return found?.id ?? null;
  });
}

/** A short-lived URL that serves the file as a download, never rendered inline, and the file. */
export async function downloadUrl(deps: Deps, account: Account, attachmentId: string) {
  const { file: found, ticketId } = await readAttachment(deps, account, attachmentId);
  const url = await deps.storage.downloadUrl(
    found.storageKey,
    { filename: found.filename, contentType: found.contentType },
    deps.config.attachments.downloadUrlTtlSeconds,
  );
  return { url, attachment: found, ticketId };
}
