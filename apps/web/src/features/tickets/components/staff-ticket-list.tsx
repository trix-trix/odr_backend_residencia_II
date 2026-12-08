import type { AccountResponse, TicketSummary } from '@residencia/contracts';
import { Link } from '@tanstack/react-router';
import { ArrowUpRightIcon, InboxIcon } from 'lucide-react';

import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
import { SurfaceCard } from '@/components/surface-card';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { conversationReadOnlyReason } from '@/features/conversations/can-write';
import { formatDateTime } from '@/lib/format';
import { ticketTypeLabels } from '@/lib/labels';

import { SlaBadge } from './sla-badge';
import { PriorityBadge, StatusBadge } from './status-badge';

type StaffTicketListProps = {
  tickets: readonly TicketSummary[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onOpen: (ticket: TicketSummary) => void;
  emptyMessage: string;
  account?: AccountResponse;
  names?: ReadonlyMap<string, string>;
  sectorNames?: ReadonlyMap<string, string>;
};

export function StaffTicketList({
  tickets,
  loading = false,
  error = null,
  onRetry,
  onOpen,
  emptyMessage,
  account,
  names,
  sectorNames,
}: StaffTicketListProps) {
  if (loading) {
    return (
      <SurfaceCard padding="none" className="overflow-hidden">
        <SkeletonGroup label="Carregando atendimentos…">
          <div className="flex h-12 items-center gap-4 border-b border-(--border-subtle) bg-(--surface-subtle) px-4">
            {[24, 32, 20, 24, 28].map((width, index) => (
              <Skeleton key={index} className="h-3" style={{ width: `${width * 0.25}rem` }} />
            ))}
          </div>
          <div className="flex flex-col divide-y divide-(--border-subtle)">
            {[0, 1, 2].map((row) => (
              <div key={row} className="flex h-16 items-center gap-4 px-4">
                {[32, 48, 24, 28, 20].map((width, index) => (
                  <Skeleton key={index} className="h-4" style={{ width: `${width * 0.25}rem` }} />
                ))}
              </div>
            ))}
          </div>
        </SkeletonGroup>
      </SurfaceCard>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {error ? (
        <SurfaceCard padding="md">
          <QueryError message={error} onRetry={onRetry} />
        </SurfaceCard>
      ) : null}

      {tickets.length === 0 && !error ? (
        <SurfaceCard padding="md">
          <Empty>
            <span className="consumer-icon">
              <InboxIcon aria-hidden />
            </span>
            <EmptyDescription>{emptyMessage}</EmptyDescription>
          </Empty>
        </SurfaceCard>
      ) : null}

      {tickets.length > 0 ? (
        <SurfaceCard
          role="region"
          aria-label="Tabela de atendimentos"
          tabIndex={0}
          padding="none"
          className="staff-table-wrap"
        >
          <Table className="staff-ticket-table">
            <TableHeader className="bg-(--surface-subtle)">
              <TableRow className="hover:bg-transparent">
                <TableHead className="h-12 px-4 text-xs font-semibold tracking-wide text-muted-foreground">
                  Protocolo
                </TableHead>
                <TableHead className="h-12 text-xs font-semibold tracking-wide text-muted-foreground">
                  Tipo
                </TableHead>
                <TableHead className="h-12 min-w-64 text-xs font-semibold tracking-wide text-muted-foreground">
                  Assunto
                </TableHead>
                <TableHead className="h-12 text-xs font-semibold tracking-wide text-muted-foreground">
                  Categoria
                </TableHead>
                <TableHead className="h-12 min-w-36 text-xs font-semibold tracking-wide text-muted-foreground">
                  Prioridade
                </TableHead>
                <TableHead className="h-12 min-w-40 text-xs font-semibold tracking-wide text-muted-foreground">
                  Situação
                </TableHead>
                <TableHead className="h-12 min-w-36 text-xs font-semibold tracking-wide text-muted-foreground">
                  Prazo (SLA)
                </TableHead>
                <TableHead className="h-12 text-xs font-semibold tracking-wide text-muted-foreground">
                  Atribuição
                </TableHead>
                <TableHead className="h-12 text-xs font-semibold tracking-wide text-muted-foreground">
                  Setor
                </TableHead>
                <TableHead className="h-12 text-xs font-semibold tracking-wide text-muted-foreground">
                  Atualizado
                </TableHead>
                <TableHead className="staff-table-action h-12 min-w-32 px-4 text-right text-xs font-semibold tracking-wide text-muted-foreground">
                  Ação
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tickets.map((ticket) => (
                <TableRow key={ticket.id} className="group">
                  <TableCell className="px-4 py-3 font-mono text-xs font-medium text-(--brand-accent-ink)">
                    {ticket.trackingCode}
                  </TableCell>
                  <TableCell data-label="Tipo" className="py-3 text-muted-foreground">
                    {ticketTypeLabels[ticket.type]}
                  </TableCell>
                  <TableCell className="max-w-80 whitespace-normal wrap-anywhere py-3 font-medium leading-snug">
                    {ticket.problem}
                  </TableCell>
                  <TableCell
                    data-label="Categoria"
                    className="max-w-56 whitespace-normal py-3 text-muted-foreground"
                  >
                    {ticket.categoryName}
                  </TableCell>
                  <TableCell data-label="Prioridade" className="min-w-36 py-3">
                    {ticket.priority !== null ? (
                      <PriorityBadge priority={ticket.priority} />
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell data-label="Situação" className="min-w-40 py-3">
                    <StatusBadge status={ticket.status} />
                  </TableCell>
                  <TableCell data-label="Prazo (SLA)" className="min-w-36 py-3">
                    <SlaBadge status={ticket.slaStatus} />
                  </TableCell>
                  <TableCell
                    data-label="Atribuição"
                    className={`py-3 ${ticket.assigneeId === null ? 'text-muted-foreground' : ''}`}
                  >
                    {ticket.assigneeId === null
                      ? 'Sem responsável'
                      : ticket.assigneeId === account?.id
                        ? (account?.name ?? 'Você')
                        : (names?.get(ticket.assigneeId) ?? 'Responsável definido')}
                  </TableCell>
                  <TableCell
                    data-label="Setor"
                    className="max-w-44 whitespace-normal wrap-anywhere py-3 text-muted-foreground"
                  >
                    {ticket.sectorId === null
                      ? 'Sem setor'
                      : (sectorNames?.get(ticket.sectorId) ?? 'Setor definido')}
                  </TableCell>
                  <TableCell data-label="Atualizado" className="py-3 text-muted-foreground">
                    {formatDateTime(ticket.updatedAt)}
                  </TableCell>
                  <TableCell className="staff-table-action min-w-32 px-4 py-3 text-right group-hover:bg-muted">
                    <div className="flex flex-wrap items-center justify-start gap-1 sm:justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Detalhes: ${ticket.problem}`}
                        onClick={() => onOpen(ticket)}
                        className="text-(--brand-accent-ink)"
                      >
                        <span>Detalhes</span>
                        <ArrowUpRightIcon aria-hidden="true" />
                      </Button>
                      {account &&
                        conversationReadOnlyReason(
                          {
                            status: ticket.status,
                            assignee: ticket.assigneeId
                              ? { id: ticket.assigneeId, kind: 'EMPLOYEE', name: null }
                              : null,
                          },
                          account,
                        ) === null && (
                          <Link
                            to="/atendimentos/$ticketId/responder"
                            params={{ ticketId: ticket.id }}
                            className="consumer-text-link inline-flex px-2 py-1"
                          >
                            Responder
                          </Link>
                        )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="hidden border-t border-(--border-subtle) px-4 py-2 text-xs text-muted-foreground sm:block 2xl:hidden">
            Deslize a tabela horizontalmente para consultar as demais colunas.
          </p>
        </SurfaceCard>
      ) : null}
    </div>
  );
}
