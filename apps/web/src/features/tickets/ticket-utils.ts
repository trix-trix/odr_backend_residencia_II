import type { Ticket } from './ticket-types'

export const nextTicketId = (items: Ticket[]) =>
  String(Math.max(12542, ...items.map((ticket) => Number(ticket.id))) + 1)
