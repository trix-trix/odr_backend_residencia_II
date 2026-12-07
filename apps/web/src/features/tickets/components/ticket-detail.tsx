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
  summaryOnly?: boolean;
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

export function TicketDetail({
  ticket,
  staffView = false,
  summaryOnly = false,
}: TicketDetailProps) {
  const { assignee } = ticket;

  if (summaryOnly) {
    return (
      <div className="consumer-detail-grid">
        <section className="consumer-surface consumer-detail-panel space-y-4">
          <h2 className="text-lg font-semibold">Descrição do problema</h2>
          <p className="whitespace-pre-wrap wrap-anywhere">{ticket.problem}</p>
          {ticket.details || ticket.involved ? (
            <div className="space-y-3 border-t pt-4">
              <h3 className="font-semibold">Informações adicionais</h3>
              <dl className="space-y-3">
                {ticket.details && <Field label="Detalhes">{ticket.details}</Field>}
                {ticket.involved && <Field label="Envolvidos">{ticket.involved}</Field>}
              </dl>
            </div>
          ) : null}
          {ticket.proposedSolution ? (
            <div className="rounded-xl bg-primary/8 p-4">
              <h3 className="mb-2 font-semibold">Solução proposta</h3>
              <p className="whitespace-pre-wrap wrap-anywhere">{ticket.proposedSolution}</p>
            </div>
          ) : null}
          {ticket.resolution ? (
            <dl>
              <Field label="Resultado">{ticket.resolution}</Field>
            </dl>
          ) : null}
        </section>
        <section className="consumer-surface consumer-detail-panel space-y-4">
          <h2 className="text-lg font-semibold">Informações do atendimento</h2>
          <dl className="grid gap-4 sm:grid-cols-2">
            <Field label="Tipo">{ticketTypeLabels[ticket.type]}</Field>
            <Field label="Categoria">{ticket.categoryName}</Field>
            <Field label="Prioridade">
              {ticket.priority ? (
                <PriorityBadge priority={ticket.priority} />
              ) : (
                'Ainda não definida'
              )}
            </Field>
            <Field label="Setor">{ticket.sectorName ?? 'Ainda não encaminhado'}</Field>
            <Field label="Atendente">
              {assignee ? (assignee.name ?? 'Equipe de atendimento') : 'Ainda não atribuído'}
            </Field>
            <Field label="Registrado em">{formatDateTime(ticket.createdAt)}</Field>
            <Field label="Última atualização">{formatDateTime(ticket.updatedAt)}</Field>
            {ticket.incidentDate && (
              <Field label="Data do ocorrido">{formatIncidentDate(ticket.incidentDate)}</Field>
            )}
            {ticket.resolutionPath && (
              <Field label="Caminho de resolução">
                {resolutionPathLabels[ticket.resolutionPath]}
              </Field>
            )}
            {ticket.resolvedAt && (
              <Field label="Resolvido em">{formatDateTime(ticket.resolvedAt)}</Field>
            )}
            {ticket.closedAt && (
              <Field label="Encerrado em">{formatDateTime(ticket.closedAt)}</Field>
            )}
          </dl>
        </section>
      </div>
    );
  }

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

      <dl
        className={
          staffView ? 'grid gap-5 sm:grid-cols-2 xl:grid-cols-3' : 'grid gap-4 sm:grid-cols-2'
        }
      >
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
