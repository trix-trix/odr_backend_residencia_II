import { type FormEvent, useState } from 'react';
import type { AccountResponse, TicketResponse } from '@residencia/contracts';
import { RotateCcwIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useReopenTicket } from '@/features/tickets/queries';
import { messageForError } from '@/lib/error-messages';
import { hasPermission } from '@/lib/permissions';

function canReopenTicket(ticket: TicketResponse, account: AccountResponse): boolean {
  if (ticket.status !== 'RESOLVED') return false;
  if (account.kind === 'CONSUMER') return hasPermission(account, 'TICKET_REPLY');
  return hasPermission(account, 'TICKET_ASSIGN');
}

export function ReopenTicketPanel({
  ticket,
  account,
}: {
  ticket: TicketResponse;
  account: AccountResponse;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  // Staff choose whether the consumer reads their reason; a consumer's own reason is always theirs.
  const [reasonPublic, setReasonPublic] = useState(false);
  const isStaff = account.kind === 'EMPLOYEE';
  const [validationError, setValidationError] = useState<string | null>(null);
  const reopen = useReopenTicket(ticket.id);

  if (!canReopenTicket(ticket, account)) return null;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = reason.trim();
    if (trimmed.length === 0) {
      setValidationError('Informe o motivo da reabertura.');
      return;
    }
    setValidationError(null);
    reopen.mutate(isStaff ? { reason: trimmed, notePublic: reasonPublic } : { reason: trimmed }, {
      onSuccess: () => {
        setReason('');
        setOpen(false);
      },
    });
  };

  return (
    <section
      aria-label="Reabrir chamado"
      className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-sm sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="font-semibold">Não concordou com a resolução?</h2>
          <p className="text-sm text-muted-foreground">
            Você pode reabrir este chamado enquanto ele ainda não foi encerrado.
          </p>
        </div>
        {!open ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setOpen(true)}
            className="gap-2"
          >
            <RotateCcwIcon aria-hidden="true" className="size-4" />
            Reabrir chamado
          </Button>
        ) : null}
      </div>

      {open ? (
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 border-t pt-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`reopen-reason-${ticket.id}`}>Motivo da reabertura</Label>
            <Textarea
              id={`reopen-reason-${ticket.id}`}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder="Explique o que ainda precisa ser resolvido..."
              disabled={reopen.isPending}
            />
            {isStaff ? (
              <div className="flex items-center gap-2">
                <Checkbox
                  id={`reopen-public-${ticket.id}`}
                  checked={reasonPublic}
                  onCheckedChange={(checked) => setReasonPublic(checked)}
                />
                <Label htmlFor={`reopen-public-${ticket.id}`} className="font-normal">
                  Mostrar o motivo ao consumidor
                </Label>
              </div>
            ) : null}
          </div>
          {validationError ? (
            <p role="alert" className="text-sm text-destructive">
              {validationError}
            </p>
          ) : null}
          {reopen.isError ? (
            <p role="alert" className="text-sm text-destructive">
              {messageForError(
                reopen.error,
                'Não foi possível reabrir o chamado. Tente novamente.',
              )}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" size="sm" disabled={reopen.isPending}>
              {reopen.isPending ? 'Reabrindo…' : 'Confirmar reabertura'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={reopen.isPending}
              onClick={() => {
                setOpen(false);
                setValidationError(null);
              }}
            >
              Cancelar
            </Button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
