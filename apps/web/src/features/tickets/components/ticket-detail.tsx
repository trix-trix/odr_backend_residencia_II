import type { ReactNode } from 'react';
import type { TicketResponse } from '@residencia/contracts';

import { formatDateTime } from '@/lib/format';
import { resolutionPathLabels, ticketTypeLabels } from '@/lib/labels';

import { PageHeading } from '@/components/page-heading';

import { PriorityBadge, StatusBadge } from './status-badge';

type TicketDetailProps = {
  ticket: TicketResponse;
  /** Employee details show the protocol as a compact case header. */
  staffView?: boolean;
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="break-words whitespace-pre-wrap">{children}</dd>
    </div>
  );
}

// Split rather than new Date(): a date-only ISO string parses as UTC and can show the day before.
function formatIncidentDate(iso: string): string {
  return iso.split('-').reverse().join('/');
}

export function TicketDetail({ ticket, staffView = false }: TicketDetailProps) {
  const { assignee } = ticket;

  return (
    <article className="flex flex-col gap-6">
      <header className={staffView ? 'flex flex-col gap-3 border-b pb-5' : 'flex flex-col gap-3'}>
        {staffView ? (
          <h2 className="font-heading text-xl font-medium leading-snug break-words whitespace-pre-wrap">
            {ticket.problem}
          </h2>
        ) : (
          <PageHeading title={ticket.problem} className="text-xl whitespace-pre-wrap" />
        )}
        {!staffView ? (
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={ticket.status} />
            {ticket.priority !== null ? <PriorityBadge priority={ticket.priority} /> : null}
          </div>
        ) : null}
      </header>

      <dl className={staffView ? 'grid gap-5 sm:grid-cols-2 xl:grid-cols-3' : 'grid gap-4 sm:grid-cols-2'}>
        {!staffView ? (
          <Field label="Código de acompanhamento">
            <span className="font-mono">{ticket.trackingCode}</span>
          </Field>
        ) : null}
        <Field label="Tipo">{ticketTypeLabels[ticket.type]}</Field>
        <Field label="Categoria">{ticket.categoryName}</Field>
        <Field label="Setor">{ticket.sectorName ?? 'Ainda não encaminhado'}</Field>
        <Field label="Atendente">
          {assignee ? (assignee.name ?? 'Equipe de atendimento') : 'Ainda não atribuído'}
        </Field>
        <Field label="Registrado em">{formatDateTime(ticket.createdAt)}</Field>
        <Field label="Última atualização">{formatDateTime(ticket.updatedAt)}</Field>

        {ticket.details ? (
          <Field label={staffView ? 'Descrição' : 'Detalhes'}>{ticket.details}</Field>
        ) : null}
        {ticket.incidentDate ? (
          <Field label="Data do ocorrido">{formatIncidentDate(ticket.incidentDate)}</Field>
        ) : null}
        {ticket.involved ? <Field label="Envolvidos">{ticket.involved}</Field> : null}
        {ticket.proposedSolution ? (
          <Field label="Solução proposta">{ticket.proposedSolution}</Field>
        ) : null}
        {ticket.resolutionPath ? (
          <Field label="Caminho de resolução">{resolutionPathLabels[ticket.resolutionPath]}</Field>
        ) : null}
        {ticket.resolution ? <Field label="Resultado">{ticket.resolution}</Field> : null}
        {ticket.resolvedAt ? (
          <Field label="Resolvido em">{formatDateTime(ticket.resolvedAt)}</Field>
        ) : null}
        {ticket.closedAt ? (
          <Field label="Encerrado em">{formatDateTime(ticket.closedAt)}</Field>
        ) : null}
      </dl>
    </article>
  );
}
