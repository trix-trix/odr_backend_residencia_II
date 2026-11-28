import { TicketStatus } from '@residencia/contracts';
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_CONSUMER_REPLY_DAYS,
  DEFAULT_FIRST_RESPONSE_DAYS,
  addCalendarDays,
  computeSlaStatus,
} from '../../../src/modules/tickets/sla';
import {
  TICKET_ACTIONS,
  type TicketAction,
  assertTransitionAllowed,
  canTransition,
  nextStatusFor,
} from '../../../src/modules/tickets/state-machine';

const EXPECTED_TRANSITIONS: Record<TicketStatus, Partial<Record<TicketAction, TicketStatus>>> = {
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

describe('ticket state machine', () => {
  it('validates every (TicketStatus, TicketAction) combination exhaustively', () => {
    for (const status of TicketStatus.options) {
      for (const action of TICKET_ACTIONS) {
        const expected = EXPECTED_TRANSITIONS[status][action];
        if (expected) {
          expect(canTransition(status, action), `${status} + ${action}`).toBe(true);
          expect(() => {
            assertTransitionAllowed(status, action);
          }).not.toThrow();
          expect(nextStatusFor(status, action), `${status} + ${action}`).toBe(expected);
        } else {
          expect(canTransition(status, action), `${status} + ${action}`).toBe(false);
          expect(() => {
            assertTransitionAllowed(status, action);
          }).toThrow();
          expect(() => nextStatusFor(status, action)).toThrow();
        }
      }
    }
  });

  it('rejects every action on CLOSED with 409 Conflict', () => {
    for (const action of TICKET_ACTIONS) {
      try {
        assertTransitionAllowed('CLOSED', action);
        expect.unreachable(`CLOSED should reject ${action}`);
      } catch (err) {
        expect((err as { statusCode?: number }).statusCode).toBe(409);
      }
    }
  });
});

describe('SLA calculation helpers', () => {
  it('adds exact calendar days', () => {
    const base = new Date('2026-06-01T12:00:00.000Z');
    expect(addCalendarDays(base, DEFAULT_FIRST_RESPONSE_DAYS).toISOString()).toBe(
      '2026-06-11T12:00:00.000Z',
    );
    expect(addCalendarDays(base, DEFAULT_CONSUMER_REPLY_DAYS).toISOString()).toBe(
      '2026-06-11T12:00:00.000Z',
    );
  });

  it('returns MET when firstRespondedAt is present or ticket is RESOLVED/CLOSED', () => {
    const due = new Date('2026-06-11T12:00:00.000Z');
    const pastDue = new Date('2026-06-20T12:00:00.000Z');

    expect(
      computeSlaStatus(
        { status: 'IN_SERVICE', firstResponseDueAt: due, firstRespondedAt: new Date('2026-06-02T00:00:00.000Z') },
        pastDue,
      ),
    ).toBe('MET');
    expect(
      computeSlaStatus({ status: 'RESOLVED', firstResponseDueAt: due, firstRespondedAt: null }, pastDue),
    ).toBe('MET');
    expect(
      computeSlaStatus({ status: 'CLOSED', firstResponseDueAt: due, firstRespondedAt: null }, pastDue),
    ).toBe('MET');
  });

  it('returns ON_TRACK, DUE_TODAY, and OVERDUE at the exact 24h and 0ms boundaries', () => {
    const due = new Date('2026-06-11T12:00:00.000Z');

    // > 24h remaining
    expect(
      computeSlaStatus(
        { status: 'SUBMITTED', firstResponseDueAt: due, firstRespondedAt: null },
        new Date('2026-06-10T11:59:59.999Z'),
      ),
    ).toBe('ON_TRACK');

    // exactly 24h remaining
    expect(
      computeSlaStatus(
        { status: 'SUBMITTED', firstResponseDueAt: due, firstRespondedAt: null },
        new Date('2026-06-10T12:00:00.000Z'),
      ),
    ).toBe('DUE_TODAY');

    // exactly at deadline (0ms remaining)
    expect(
      computeSlaStatus(
        { status: 'IN_SERVICE', firstResponseDueAt: due, firstRespondedAt: null },
        new Date('2026-06-11T12:00:00.000Z'),
      ),
    ).toBe('DUE_TODAY');

    // 1ms past deadline
    expect(
      computeSlaStatus(
        { status: 'IN_SERVICE', firstResponseDueAt: due, firstRespondedAt: null },
        new Date('2026-06-11T12:00:00.001Z'),
      ),
    ).toBe('OVERDUE');
  });
});
