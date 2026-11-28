import { httpErrors } from '@fastify/sensible';
import type { TicketStatus } from '@residencia/contracts';

export const TICKET_ACTIONS = [
  'ROUTE',
  'ASSIGN',
  'PRIORITIZE',
  'START_NEGOTIATION',
  'START_MEDIATION',
  'CHOOSE_OTHER_PATH',
  'RESOLVE',
  'REOPEN',
  'CLOSE',
] as const;

export type TicketAction = (typeof TICKET_ACTIONS)[number];

/**
 * Exhaustive transition matrix covering all 7 TicketStatus values.
 * Every allowed (fromStatus, action) pair maps to its resulting TicketStatus;
 * absent pairs are forbidden and throw 409 Conflict. CLOSED is strictly terminal.
 */
const TRANSITIONS: Record<TicketStatus, Partial<Record<TicketAction, TicketStatus>>> = {
  SUBMITTED: {
    ROUTE: 'ROUTED',
    ASSIGN: 'IN_SERVICE',
    PRIORITIZE: 'SUBMITTED',
  },
  ROUTED: {
    ROUTE: 'ROUTED',
    ASSIGN: 'IN_SERVICE',
    PRIORITIZE: 'ROUTED',
  },
  IN_SERVICE: {
    ROUTE: 'IN_SERVICE',
    ASSIGN: 'IN_SERVICE',
    PRIORITIZE: 'IN_SERVICE',
    START_NEGOTIATION: 'IN_NEGOTIATION',
    START_MEDIATION: 'IN_MEDIATION',
    CHOOSE_OTHER_PATH: 'IN_SERVICE',
    RESOLVE: 'RESOLVED',
  },
  IN_NEGOTIATION: {
    ROUTE: 'IN_NEGOTIATION',
    ASSIGN: 'IN_NEGOTIATION',
    PRIORITIZE: 'IN_NEGOTIATION',
    START_NEGOTIATION: 'IN_NEGOTIATION',
    START_MEDIATION: 'IN_MEDIATION',
    CHOOSE_OTHER_PATH: 'IN_SERVICE',
    RESOLVE: 'RESOLVED',
  },
  IN_MEDIATION: {
    PRIORITIZE: 'IN_MEDIATION',
    RESOLVE: 'RESOLVED',
  },
  RESOLVED: {
    PRIORITIZE: 'RESOLVED',
    REOPEN: 'IN_SERVICE',
    CLOSE: 'CLOSED',
  },
  CLOSED: {},
};

export function canTransition(currentStatus: TicketStatus, action: TicketAction): boolean {
  return TRANSITIONS[currentStatus][action] !== undefined;
}

export function assertTransitionAllowed(currentStatus: TicketStatus, action: TicketAction): void {
  if (!canTransition(currentStatus, action)) {
    throw httpErrors.conflict(
      currentStatus === 'CLOSED'
        ? 'Ticket is closed'
        : 'Ticket is not in a state that allows this action',
    );
  }
}

export function nextStatusFor(currentStatus: TicketStatus, action: TicketAction): TicketStatus {
  const next = TRANSITIONS[currentStatus][action];
  if (!next) {
    assertTransitionAllowed(currentStatus, action);
    throw httpErrors.conflict('Ticket is not in a state that allows this action');
  }
  return next;
}
