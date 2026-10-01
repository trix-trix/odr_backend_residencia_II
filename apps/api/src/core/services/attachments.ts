import { createHash, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';

import { asc, count, eq, inArray, or, sql } from 'drizzle-orm';

import type { Database, Executor } from '../../db/client';
import {
  type Attachment,
  type Conversation,
  type Message,
  type Ticket,
  attachment,
  conversation,
  message,
  ticket,
} from '../../db/schema';
import { type Actor, can, isActor } from '../domain/actor';
import { sanitizeFilename } from '../domain/attachment-filename';
import type { AttachmentLimits } from '../domain/attachment-limits';
import { type AttachmentMediaType, SNIFF_LENGTH, sniff } from '../domain/attachment-media-type';
import {
  AttachmentTooLargeError,
  ConflictError,
  ForbiddenError,
  InvalidAttachmentError,
  NotFoundError,
  UnsupportedAttachmentTypeError,
} from '../errors';
import type { StoragePort } from '../ports/storage';
import { canReadTicket } from './ticket-access-policy';

/**
 * An upload as the core sees it, independent of the request it arrived in.
 * `open` may be called more than once, each time from the first byte.
 */
export interface IncomingFile {
  /** What the uploader called it; a label only, never trusted. */
  readonly filename: string | null;
  /** The byte count the transport measured. */
  readonly size: number;
  open(): Readable;
}

/** An attachment the caller may read, with its bytes opened. The caller consumes `content`. */
export interface StoredFile {
  readonly attachment: Attachment;
  readonly content: Readable;
}

export interface Logger {
  warn(details: object, message: string): void;
}

interface MessageContext {
  readonly message: Message;
  readonly conversation: Conversation;
  readonly ticket: Ticket;
}

/**
 * Accepts, lists and serves the files filed with a chamado or sent with a
 * message.
 *
 * Reading follows the chamado: whoever may read it may read every file on it,
 * and whoever may not is told the file does not exist. Writing is narrower.
 * Only the consumer who filed a chamado attaches to it directly ("Anexar
 * mídia"), and a file sent in a conversation attaches to a message its own
 * author wrote.
 *
 * Bytes are stored before the row is written, and outside the transaction, so
 * no row lock is held across a slow upload. The row is then written under a
 * lock on the chamado, which keeps two concurrent uploads from both passing the
 * per-chamado limits. If anything after the store fails, the stored object is
 * removed. A crash between the two leaves an object no row points at; nothing
 * can reach it, and it is garbage for a future sweep.
 */
export class Attachments {
  constructor(
    private readonly db: Database,
    private readonly storage: StoragePort,
    private readonly limits: AttachmentLimits,
    private readonly log: Logger,
  ) {}

  /** Files a document with the chamado itself: "Anexar mídia". */
  async attachToTicket(actor: Actor, ticketId: string, file: IncomingFile): Promise<Attachment> {
    const found = await this.readableTicket(actor, ticketId);
    if (actor.kind !== 'CONSUMER' || !can(actor, 'TICKET_SUBMIT')) {
      throw new ForbiddenError(
        'Only the consumer who filed a chamado attaches files to it; staff attach to a message',
      );
    }
    requireOpen(found);
    return this.store(actor, found, null, file);
  }

  /** Attaches a file to a message the caller wrote. */
  async attachToMessage(actor: Actor, messageId: string, file: IncomingFile): Promise<Attachment> {
    const context = await this.readableMessage(actor, messageId);
    if (!isActor(actor, context.message.authorKind, context.message.authorId)) {
      throw new ForbiddenError("Only a message's author attaches files to it");
    }
    if (!can(actor, actor.kind === 'CONSUMER' ? 'TICKET_REPLY' : 'TICKET_RESPOND')) {
      throw new ForbiddenError('This account may not reply on a chamado');
    }
    if (context.conversation.closedAt !== null) {
      throw new ConflictError('This conversation is closed');
    }
    requireOpen(context.ticket);
    return this.store(actor, context.ticket, context.message.id, file);
  }

  /** The files filed with a chamado itself, oldest first. */
  async listForTicket(actor: Actor, ticketId: string): Promise<Attachment[]> {
    const found = await this.readableTicket(actor, ticketId);
    return this.db
      .select()
      .from(attachment)
      .where(eq(attachment.ticketId, found.id))
      .orderBy(asc(attachment.uploadedAt));
  }

  /** The files sent with one message, oldest first. */
  async listForMessage(actor: Actor, messageId: string): Promise<Attachment[]> {
    const context = await this.readableMessage(actor, messageId);
    return this.db
      .select()
      .from(attachment)
      .where(eq(attachment.messageId, context.message.id))
      .orderBy(asc(attachment.uploadedAt));
  }

  async get(actor: Actor, attachmentId: string): Promise<Attachment> {
    const [found] = await this.db.select().from(attachment).where(eq(attachment.id, attachmentId));
    const ticketId =
      found?.ticketId ?? (found?.messageId ? await this.ticketIdOf(found.messageId) : null);
    const [owner] = ticketId
      ? await this.db.select().from(ticket).where(eq(ticket.id, ticketId))
      : [];
    if (!found || !owner || !canReadTicket(actor, owner)) {
      throw new NotFoundError('Attachment not found');
    }
    return found;
  }

  /** Opens a readable attachment's bytes. */
  async open(actor: Actor, attachmentId: string): Promise<StoredFile> {
    const found = await this.get(actor, attachmentId);
    return { attachment: found, content: await this.storage.open(found.storageKey) };
  }

  private async store(
    actor: Actor,
    owner: Ticket,
    messageId: string | null,
    file: IncomingFile,
  ): Promise<Attachment> {
    if (file.size <= 0) {
      throw new InvalidAttachmentError('The file is empty');
    }
    if (file.size > this.limits.maxFileBytes) {
      throw new AttachmentTooLargeError(this.limits.maxFileBytes);
    }
    // Checked again under the lock; this pass only spares storing a file that
    // would be refused anyway.
    await this.requireRoomFor(this.db, owner.id, file.size);

    const id = randomUUID();
    // Derived from identifiers alone, so nothing a client sends reaches a path.
    const storageKey = `tickets/${owner.id}/${id}`;
    const stored = await this.storeBytes(storageKey, file);
    try {
      return await this.db.transaction(async (tx) => {
        const [locked] = await tx
          .select()
          .from(ticket)
          .where(eq(ticket.id, owner.id))
          .for('update');
        if (!locked) {
          throw new NotFoundError('Chamado not found');
        }
        requireOpen(locked);
        await this.requireRoomFor(tx, locked.id, file.size);
        const [created] = await tx
          .insert(attachment)
          .values({
            id,
            version: 0,
            ticketId: messageId === null ? owner.id : null,
            messageId,
            storageKey,
            filename: sanitizeFilename(file.filename, stored.type),
            contentType: stored.type.mimeType,
            sizeBytes: file.size,
            sha256: stored.sha256,
            uploadedByKind: actor.kind,
            uploadedById: actor.id,
            uploadedAt: new Date(),
          })
          .returning();
        if (!created) {
          throw new Error('The attachment insert returned no row');
        }
        return created;
      });
    } catch (error) {
      await this.discard(storageKey);
      throw error;
    }
  }

  /**
   * Recognises the type from the leading bytes, then streams the whole file
   * into storage while hashing it, so the recorded digest is of what was stored.
   */
  private async storeBytes(
    storageKey: string,
    file: IncomingFile,
  ): Promise<{ type: AttachmentMediaType; sha256: string }> {
    const type = sniff(await readHead(file.open(), SNIFF_LENGTH));
    if (!type || !this.limits.allowedTypes.has(type)) {
      throw new UnsupportedAttachmentTypeError();
    }
    const digest = createHash('sha256');
    const source = file.open();
    const hashed = Readable.from(
      (async function* () {
        for await (const chunk of source as AsyncIterable<Buffer>) {
          digest.update(chunk);
          yield chunk;
        }
      })(),
    );
    try {
      await this.storage.put(storageKey, hashed, file.size, type.mimeType);
    } finally {
      source.destroy();
    }
    return { type, sha256: digest.digest('hex') };
  }

  private async requireRoomFor(executor: Executor, ticketId: string, incomingBytes: number) {
    const messagesOnTicket = executor
      .select({ id: message.id })
      .from(message)
      .innerJoin(conversation, eq(conversation.id, message.conversationId))
      .where(eq(conversation.ticketId, ticketId));
    const [held] = await executor
      .select({
        files: count(),
        bytes: sql<string>`COALESCE(SUM(${attachment.sizeBytes}), 0)`,
      })
      .from(attachment)
      .where(
        or(eq(attachment.ticketId, ticketId), inArray(attachment.messageId, messagesOnTicket)),
      );
    if ((held?.files ?? 0) >= this.limits.maxFilesPerTicket) {
      throw new ConflictError(`A chamado may hold at most ${this.limits.maxFilesPerTicket} files`);
    }
    if (Number(held?.bytes ?? 0) + incomingBytes > this.limits.maxBytesPerTicket) {
      throw new ConflictError(
        `A chamado may hold at most ${this.limits.maxBytesPerTicket} bytes of files`,
      );
    }
  }

  private async discard(storageKey: string): Promise<void> {
    try {
      await this.storage.delete(storageKey);
    } catch (error) {
      this.log.warn(
        { err: error, storageKey },
        'Could not remove a stored object after a failed upload',
      );
    }
  }

  /** Someone who may not read a chamado is told it does not exist. */
  private async readableTicket(actor: Actor, ticketId: string): Promise<Ticket> {
    const [found] = await this.db.select().from(ticket).where(eq(ticket.id, ticketId));
    if (!found || !canReadTicket(actor, found)) {
      throw new NotFoundError('Chamado not found');
    }
    return found;
  }

  private async readableMessage(actor: Actor, messageId: string): Promise<MessageContext> {
    const [found] = await this.db
      .select({ message, conversation, ticket })
      .from(message)
      .innerJoin(conversation, eq(conversation.id, message.conversationId))
      .innerJoin(ticket, eq(ticket.id, conversation.ticketId))
      .where(eq(message.id, messageId));
    if (!found || !canReadTicket(actor, found.ticket)) {
      throw new NotFoundError('Message not found');
    }
    return found;
  }

  private async ticketIdOf(messageId: string): Promise<string | null> {
    const [found] = await this.db
      .select({ ticketId: conversation.ticketId })
      .from(message)
      .innerJoin(conversation, eq(conversation.id, message.conversationId))
      .where(eq(message.id, messageId));
    return found?.ticketId ?? null;
  }
}

function requireOpen(found: Pick<Ticket, 'status'>): void {
  if (found.status === 'CLOSED') {
    throw new ConflictError('This chamado is closed');
  }
}

/** Reads up to `length` leading bytes, then lets the stream go. */
async function readHead(stream: Readable, length: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let read = 0;
  try {
    for await (const chunk of stream as AsyncIterable<Buffer>) {
      chunks.push(chunk);
      read += chunk.length;
      if (read >= length) {
        break;
      }
    }
  } finally {
    stream.destroy();
  }
  return Buffer.concat(chunks).subarray(0, length);
}
