import { describe, expect, it } from 'vitest';
import {
  AgreementParty,
  AgreementStatus,
  ConversationType,
  MediationStatus,
  NoAgreementReason,
  ResolutionPath,
  TicketEventKind,
  TicketPriority,
  TicketStatus,
  TicketType,
} from '@residencia/contracts';

import {
  agreementPartyLabels,
  agreementStatusLabels,
  conversationTypeLabels,
  mediationStatusLabels,
  noAgreementReasonLabels,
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

  it('mediationStatusLabels has a label for every mediation status', () => {
    expectEveryValueLabelled(
      'mediationStatusLabels',
      MediationStatus.options,
      mediationStatusLabels,
    );
  });

  it('agreementStatusLabels has a label for every agreement status', () => {
    expectEveryValueLabelled(
      'agreementStatusLabels',
      AgreementStatus.options,
      agreementStatusLabels,
    );
  });

  it('agreementPartyLabels has a label for every agreement party', () => {
    expectEveryValueLabelled('agreementPartyLabels', AgreementParty.options, agreementPartyLabels);
  });

  it('noAgreementReasonLabels has a label for every reason', () => {
    expectEveryValueLabelled(
      'noAgreementReasonLabels',
      NoAgreementReason.options,
      noAgreementReasonLabels,
    );
  });

  it('labels the mediation wait and the expired deadline in Portuguese', () => {
    expect(mediationStatusLabels.FORWARDED).toBe('Aguardando mediador');
    expect(noAgreementReasonLabels.DEADLINE_EXPIRED).toBe('O prazo terminou');
  });
});
