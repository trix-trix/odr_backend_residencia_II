import type { ActorKind, TicketEventKind } from '@residencia/contracts';

// Events whose note is written to the consumer: the resolution and the outcome of a mediation.
const ADDRESSED_TO_CONSUMER: ReadonlySet<TicketEventKind> = new Set<TicketEventKind>([
  'RESOLVED',
  'AGREEMENT_RECORDED',
  'NO_AGREEMENT_RECORDED',
  'RESULT_FORMALISED',
]);

/**
 * Whether the consumer reads an event's note. Notes staff write are internal unless marked public.
 * A consumer always reads what they wrote, the notes of the kinds addressed to them, and the
 * system's own notes (an automatic routing, an SLA notice), which carry no staff opinion.
 */
export function noteVisibleToConsumer(event: {
  kind: TicketEventKind;
  actorKind: ActorKind;
  notePublic: boolean;
}): boolean {
  return (
    event.notePublic || event.actorKind !== 'EMPLOYEE' || ADDRESSED_TO_CONSUMER.has(event.kind)
  );
}
