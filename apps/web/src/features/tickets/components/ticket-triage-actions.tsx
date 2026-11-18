import { useId, useState } from 'react';

import {
  TicketPriority,
  type AccountResponse,
  type TicketResponse,
  type TicketStatus,
} from '@residencia/contracts';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { useSectors, useAssignees } from '@/features/catalog/queries';
import { messageForError } from '@/lib/error-messages';
import { hasAnyPermission, hasPermission } from '@/lib/permissions';
import { ticketPriorityLabels } from '@/lib/labels';

import { useAssignTicket, usePrioritizeTicket, useRouteTicket } from '../queries';

const TRIAGE_PERMISSIONS = ['TICKET_PRIORITIZE', 'TICKET_RESPOND', 'TICKET_ASSIGN'] as const;
const OPEN_STATUSES: readonly TicketStatus[] = ['SUBMITTED', 'ROUTED', 'IN_SERVICE'];

/** Staff actions on a chamado. What is shown follows the account's permissions, never its cargo. */
export function TicketTriageActions({
  ticket,
  account,
}: {
  ticket: TicketResponse;
  account: AccountResponse;
}) {
  // Hooks run on every render; only the markup below depends on the account.
  const prioritize = usePrioritizeTicket(ticket.id);
  const assign = useAssignTicket(ticket.id);
  const [priority, setPriority] = useState<TicketPriority | ''>(ticket.priority ?? '');
  const priorityId = useId();

  // Provisional order (TODO.md): nothing once closed; taking and routing only while open.
  if (!hasAnyPermission(account, TRIAGE_PERMISSIONS) || ticket.status === 'CLOSED') return null;
  const open = OPEN_STATUSES.includes(ticket.status);

  const canPrioritize = hasPermission(account, 'TICKET_PRIORITIZE');
  const canTake =
    open && (hasPermission(account, 'TICKET_RESPOND') || hasPermission(account, 'TICKET_ASSIGN'));
  const canRoute = open && hasPermission(account, 'TICKET_ASSIGN');
  const isOwnAssignment = ticket.assignee?.id === account.id;

  function submitPriority() {
    if (priority === '') return;
    prioritize.mutate({ priority });
  }

  return (
    <section className="flex flex-col gap-4">
      <h3 className="text-base font-semibold">Triagem</h3>

      {canPrioritize && (
        <div className="flex flex-col gap-2">
          <h4 className="text-sm font-medium">Prioridade</h4>
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={priorityId}>Prioridade</Label>
              <NativeSelect
                id={priorityId}
                value={priority}
                onChange={(event) =>
                  setPriority(
                    event.target.value === '' ? '' : TicketPriority.parse(event.target.value),
                  )
                }
              >
                <NativeSelectOption value="">Escolha…</NativeSelectOption>
                {TicketPriority.options.map((value) => (
                  <NativeSelectOption key={value} value={value}>
                    {ticketPriorityLabels[value]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <Button
              type="button"
              disabled={priority === '' || priority === ticket.priority || prioritize.isPending}
              onClick={submitPriority}
            >
              {prioritize.isPending ? 'Salvando…' : 'Definir prioridade'}
            </Button>
          </div>
          {prioritize.isError && (
            <Alert variant="destructive">
              <AlertDescription>
                {messageForError(
                  prioritize.error,
                  'Não foi possível alterar a prioridade. Tente de novo.',
                )}
              </AlertDescription>
            </Alert>
          )}
          {prioritize.isSuccess && (
            <p role="status" className="text-sm text-muted-foreground">
              Prioridade atualizada.
            </p>
          )}
        </div>
      )}

      {canTake && (
        <div className="flex flex-col gap-2">
          <h4 className="text-sm font-medium">Atendimento</h4>
          {isOwnAssignment ? (
            <p className="text-sm text-muted-foreground">Você é o responsável por este caso.</p>
          ) : (
            <Button
              type="button"
              className="w-fit"
              disabled={assign.isPending}
              onClick={() => assign.mutate({ assigneeId: account.id })}
            >
              {assign.isPending ? 'Salvando…' : 'Assumir atendimento'}
            </Button>
          )}

          {canRoute && <AssigneePicker ticket={ticket} onAssign={(id) => assign.mutate({ assigneeId: id })} isPending={assign.isPending} />}

          {assign.isError && (
            <Alert variant="destructive">
              <AlertDescription>
                {messageForError(
                  assign.error,
                  'Não foi possível atribuir o chamado. Tente de novo.',
                )}
              </AlertDescription>
            </Alert>
          )}
          {assign.isSuccess && (
            <p role="status" className="text-sm text-muted-foreground">
              Você assumiu o atendimento.
            </p>
          )}
        </div>
      )}

      {canRoute && <RoutingAction ticket={ticket} />}
    </section>
  );
}

function AssigneePicker({
  ticket,
  onAssign,
  isPending,
}: {
  ticket: TicketResponse;
  onAssign: (assigneeId: string) => void;
  isPending: boolean;
}) {
  const assignees = useAssignees();
  const [selectedId, setSelectedId] = useState(ticket.assigneeId ?? '');
  const selectId = useId();

  function submit() {
    if (selectedId === '') return;
    onAssign(selectedId);
  }

  return (
    <div className="mt-2 flex flex-col gap-2 border-t pt-3">
      <h5 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
        Atribuir a outro mediador
      </h5>
      {assignees.isPending && (
        <p className="text-sm text-muted-foreground">Carregando mediadores…</p>
      )}
      {assignees.isError && (
        <Alert variant="destructive">
          <AlertDescription>
            {messageForError(
              assignees.error,
              'Não foi possível carregar os mediadores disponíveis.',
            )}
          </AlertDescription>
        </Alert>
      )}
      {assignees.isSuccess && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={selectId}>Mediador / Atendente</Label>
            <NativeSelect
              id={selectId}
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
            >
              <NativeSelectOption value="">Selecione…</NativeSelectOption>
              {assignees.data.map((emp) => (
                <NativeSelectOption key={emp.id} value={emp.id}>
                  {emp.sectorName ? `${emp.name} (${emp.sectorName})` : emp.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <Button
            type="button"
            variant="secondary"
            disabled={selectedId === '' || selectedId === ticket.assigneeId || isPending}
            onClick={submit}
          >
            {isPending ? 'Salvando…' : 'Atribuir'}
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * Mounted only for TICKET_ASSIGN: `useSectors` has no `enabled` option, so an
 * account without the permission must not fetch the sector list at all.
 */
function RoutingAction({ ticket }: { ticket: TicketResponse }) {
  const sectors = useSectors();
  const route = useRouteTicket(ticket.id);
  const [sectorId, setSectorId] = useState(ticket.sectorId ?? '');
  const selectId = useId();

  function submitRouting() {
    if (sectorId === '') return;
    route.mutate({ sectorId });
  }

  return (
    <div className="flex flex-col gap-2">
      <h4 className="text-sm font-medium">Encaminhamento</h4>
      {sectors.isPending && <p className="text-sm text-muted-foreground">Carregando setores…</p>}
      {sectors.isError && (
        <Alert variant="destructive">
          <AlertDescription>
            {messageForError(
              sectors.error,
              'Não foi possível carregar os setores. Atualize a página e tente de novo.',
            )}
          </AlertDescription>
        </Alert>
      )}
      {sectors.isSuccess && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={selectId}>Setor</Label>
            <NativeSelect
              id={selectId}
              value={sectorId}
              onChange={(event) => setSectorId(event.target.value)}
            >
              <NativeSelectOption value="">Escolha…</NativeSelectOption>
              {sectors.data
                .filter((sector) => sector.enabled)
                .map((sector) => (
                  <NativeSelectOption key={sector.id} value={sector.id}>
                    {sector.name}
                  </NativeSelectOption>
                ))}
            </NativeSelect>
          </div>
          <Button
            type="button"
            disabled={sectorId === '' || sectorId === (ticket.sectorId ?? '') || route.isPending}
            onClick={submitRouting}
          >
            {route.isPending ? 'Salvando…' : 'Encaminhar ao setor'}
          </Button>
        </div>
      )}
      {route.isError && (
        <Alert variant="destructive">
          <AlertDescription>
            {messageForError(
              route.error,
              'Não foi possível encaminhar o chamado ao setor. Tente de novo.',
            )}
          </AlertDescription>
        </Alert>
      )}
      {route.isSuccess && (
        <p role="status" className="text-sm text-muted-foreground">
          Caso encaminhado ao setor.
        </p>
      )}
    </div>
  );
}
