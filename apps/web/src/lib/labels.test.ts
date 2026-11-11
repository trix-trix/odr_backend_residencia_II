import { describe, expect, it } from 'vitest';
import {
  ConversationType,
  ResolutionPath,
  TicketEventKind,
  TicketPriority,
  TicketStatus,
  TicketType,
} from '@residencia/contracts';

import {
  conversationTypeLabels,
  resolutionPathLabels,
  ticketEventKindLabels,
  ticketPriorityLabels,
  ticketStatusLabels,
  ticketTypeLabels,
} from './labels';

function expectEveryValueLabelled<T extends string>(
  name: string,
  options: readonly T[],
  labels: Record<T, string>,
): void {
  for (const value of options) {
    expect(labels[value], `${name}.${value}`).toBeTruthy();
  }
}

describe('label maps', () => {
  it('ticketStatusLabels has a label for every status', () => {
    expectEveryValueLabelled('ticketStatusLabels', TicketStatus.options, ticketStatusLabels);
  });

  it('ticketTypeLabels has a label for every type', () => {
    expectEveryValueLabelled('ticketTypeLabels', TicketType.options, ticketTypeLabels);
  });

  it('ticketPriorityLabels has a label for every priority', () => {
    expectEveryValueLabelled('ticketPriorityLabels', TicketPriority.options, ticketPriorityLabels);
  });

  it('resolutionPathLabels has a label for every resolution path', () => {
    expectEveryValueLabelled('resolutionPathLabels', ResolutionPath.options, resolutionPathLabels);
  });

  it('conversationTypeLabels has a label for every conversation type', () => {
    expectEveryValueLabelled(
      'conversationTypeLabels',
      ConversationType.options,
      conversationTypeLabels,
    );
  });

  it('ticketEventKindLabels has a label for every event kind', () => {
    expectEveryValueLabelled(
      'ticketEventKindLabels',
      TicketEventKind.options,
      ticketEventKindLabels,
    );
  });

  it('labels the closed status in Portuguese', () => {
    expect(ticketStatusLabels.CLOSED).toBe('Caso encerrado');
  });
});
