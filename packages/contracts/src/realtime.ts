import { z } from 'zod';

import { MessageResponse } from './conversations';

export const RealtimeEvent = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ready'), companySlug: z.string() }),
  z.object({
    type: z.literal('message.created'),
    ticketId: z.uuid(),
    conversationId: z.uuid(),
    message: MessageResponse,
  }),
  z.object({
    type: z.literal('notification.created'),
    notificationId: z.uuid(),
    ticketId: z.uuid().nullable(),
  }),
  z.object({ type: z.literal('ticket.updated'), ticketId: z.uuid() }),
]);
export type RealtimeEvent = z.infer<typeof RealtimeEvent>;
