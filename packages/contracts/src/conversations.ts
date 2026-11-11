// Served by apps/api/src/modules/conversations. Mediation conversations have no flow yet.
import { z } from 'zod';

import { ConversationType } from './enums';
import { ActorRef, CursorQuery, cursorPageOf } from './common';
import { AttachmentResponse } from './attachments';

export const MESSAGE_MAX_LENGTH = 5000;
export const MESSAGE_MAX_ATTACHMENTS = 20;

/** One per ticket and type, so mediation messages stay apart from attendance. */
export const ConversationResponse = z.object({
  id: z.uuid(),
  ticketId: z.uuid(),
  type: ConversationType,
  openedAt: z.iso.datetime(),
  closedAt: z.iso.datetime().nullable(),
});
export type ConversationResponse = z.infer<typeof ConversationResponse>;

export const ConversationList = z.array(ConversationResponse);
export type ConversationList = z.infer<typeof ConversationList>;

/** Messages are immutable once sent: there is no edit or delete shape. */
export const MessageResponse = z.object({
  id: z.uuid(),
  conversationId: z.uuid(),
  author: ActorRef,
  content: z.string(),
  attachments: z.array(AttachmentResponse),
  sentAt: z.iso.datetime(),
});
export type MessageResponse = z.infer<typeof MessageResponse>;

export const MessageQuery = CursorQuery;
export type MessageQuery = z.infer<typeof MessageQuery>;

export const MessagePage = cursorPageOf(MessageResponse);
export type MessagePage = z.infer<typeof MessagePage>;

export const SendMessageRequest = z.object({
  content: z.string().trim().min(1).max(MESSAGE_MAX_LENGTH),
  attachmentIds: z.array(z.uuid()).max(MESSAGE_MAX_ATTACHMENTS).default([]),
});
export type SendMessageRequest = z.infer<typeof SendMessageRequest>;
