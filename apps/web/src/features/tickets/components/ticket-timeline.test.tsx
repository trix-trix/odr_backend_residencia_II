// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import type { TicketEventResponse } from '@residencia/contracts';
import { afterEach, describe, expect, it } from 'vitest';

import { TicketTimeline } from './ticket-timeline';

afterEach(cleanup);

const TICKET_ID = '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10';
const ACTOR_ID = '4a3b9d22-7c1e-4d0f-8b82-3e6a1f9c8d21';

function at(hour: number, minute = 0): string {
  return new Date(2026, 9, 5, hour, minute).toISOString();
}

function buildEvent(overrides: Partial<TicketEventResponse> = {}): TicketEventResponse {
  return {
    id: crypto.randomUUID(),
    ticketId: TICKET_ID,
    kind: 'SUBMITTED',
    actor: { kind: 'CONSUMER', id: null, name: null },
    note: null,
    notePublic: false,
    occurredAt: at(14),
    ...overrides,
  };
}

function items(): HTMLElement[] {
  return screen.getAllByRole('listitem');
}

describe('TicketTimeline', () => {
  it('says there are no movements when the list is empty', () => {
    render(<TicketTimeline events={[]} />);

    expect(screen.getByText('Ainda não há movimentações neste caso.')).toBeTruthy();
  });

  it('lists the events from the oldest to the newest', () => {
    render(
      <TicketTimeline
        events={[
          buildEvent({ kind: 'ASSIGNED', occurredAt: at(16) }),
          buildEvent({ kind: 'SUBMITTED', occurredAt: at(14) }),
          buildEvent({ kind: 'ROUTED', occurredAt: at(15) }),
        ]}
      />,
    );

    const labels = items().map((item) => item.textContent ?? '');
    expect(labels[0]).toContain('Chamado registrado');
    expect(labels[1]).toContain('Encaminhado ao setor');
    expect(labels[2]).toContain('Atribuído a um atendente');
  });

  it('shows the event label and who did it', () => {
    render(
      <TicketTimeline
        events={[
          buildEvent({
            kind: 'ASSIGNED',
            actor: { kind: 'EMPLOYEE', id: ACTOR_ID, name: 'Carla Dias' },
            occurredAt: at(15),
          }),
          buildEvent({
            kind: 'ROUTED',
            actor: { kind: 'SYSTEM', id: null, name: null },
            occurredAt: at(14),
          }),
          buildEvent({ kind: 'SUBMITTED', occurredAt: at(13) }),
        ]}
      />,
    );

    expect(screen.getByText('Atribuído a um atendente')).toBeTruthy();
    expect(screen.getByText('Carla Dias')).toBeTruthy();
    expect(screen.getByText('Sistema')).toBeTruthy();
    expect(screen.getByText('Você')).toBeTruthy();
  });

  it('shows the note when the event has one', () => {
    render(
      <TicketTimeline
        events={[buildEvent({ kind: 'REPLIED', note: 'Estorno em cinco dias úteis' })]}
      />,
    );

    expect(screen.getByText('Estorno em cinco dias úteis')).toBeTruthy();
  });

  it('labels an internal note for staff, and leaves a public one unlabelled', () => {
    render(
      <TicketTimeline
        viewer="EMPLOYEE"
        events={[
          buildEvent({ note: 'Só para a equipe', notePublic: false }),
          buildEvent({ note: 'Para o consumidor', notePublic: true, occurredAt: at(15) }),
        ]}
      />,
    );

    const [internal, shared] = items();
    expect(internal?.textContent).toContain('Interno');
    expect(shared?.textContent).not.toContain('Interno');
  });

  it('never shows the internal label to a consumer', () => {
    render(<TicketTimeline events={[buildEvent({ note: 'Texto', notePublic: false })]} />);

    expect(screen.queryByText('Interno')).toBeNull();
  });

  it('marks the list as busy and shows placeholders while loading', () => {
    const { container } = render(<TicketTimeline events={[]} loading />);

    expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(3);
  });

  it('shows the error in an alert', () => {
    render(<TicketTimeline events={[]} error="Falhou" />);

    expect(within(screen.getByRole('alert')).getByText('Falhou')).toBeTruthy();
  });

  it('gives each event a time element with the instant it happened', () => {
    const { container } = render(
      <TicketTimeline
        events={[
          buildEvent({ kind: 'SUBMITTED', occurredAt: at(14) }),
          buildEvent({ kind: 'ROUTED', occurredAt: at(15, 30) }),
        ]}
      />,
    );

    const times = Array.from(container.querySelectorAll('time')).map((time) =>
      time.getAttribute('dateTime'),
    );
    expect(times).toEqual([at(14), at(15, 30)]);
  });
});
