import { useId, useState } from 'react';

import type {
  AccountResponse,
  CloseMediationRequest,
  MediationResponse,
} from '@residencia/contracts';
import { RefuseMediationRequest } from '@residencia/contracts';

import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import {
  useAcceptMediation,
  useCloseMediation,
  useRefuseMediation,
  useTicketMediations,
} from '@/features/mediation/queries';
import { messageForError } from '@/lib/error-messages';
import { formatCountdown, formatDateTime } from '@/lib/format';
import { mediationStatusLabels } from '@/lib/labels';
import { hasPermission } from '@/lib/permissions';
import { validate } from '@/lib/validate';

type CloseOutcome = CloseMediationRequest['outcome'];

const JUSTIFICATION_MAX_LENGTH = 1000;

type MediationPanelProps = {
  ticketId: string;
  account: AccountResponse;
};

export function MediationPanel({ ticketId, account }: MediationPanelProps) {
  const { data, error, isPending, isError, refetch } = useTicketMediations(ticketId);
  const canConduct = hasPermission(account, 'MEDIATION_CONDUCT');

  if (isPending) {
    return (
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Mediação</h2>
        <SkeletonGroup className="flex flex-col gap-2">
          <Skeleton className="h-16 w-full" />
        </SkeletonGroup>
      </section>
    );
  }

  if (isError) {
    return (
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Mediação</h2>
        <QueryError
          message={messageForError(
            error,
            'Não foi possível carregar a mediação. Use o botão Tentar de novo.',
          )}
          onRetry={() => {
            void refetch();
          }}
        />
      </section>
    );
  }

  // A case may have no mediation at all, so an empty list shows nothing.
  if (data.length === 0) {
    return null;
  }

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">Mediação</h2>
      {data.map((mediation) => (
        <MediationItem
          key={mediation.id}
          ticketId={ticketId}
          mediation={mediation}
          canConduct={canConduct}
        />
      ))}
    </section>
  );
}

type MediationItemProps = {
  ticketId: string;
  mediation: MediationResponse;
  canConduct: boolean;
};

function MediationItem({ ticketId, mediation, canConduct }: MediationItemProps) {
  const { id, status, mediatorId, refusalJustification, responseDeadlineAt, startedAt, closedAt } =
    mediation;

  const accept = useAcceptMediation(ticketId);
  const refuse = useRefuseMediation(ticketId);
  const close = useCloseMediation(ticketId);

  const [refusing, setRefusing] = useState(false);
  const [justification, setJustification] = useState('');
  const [refusalError, setRefusalError] = useState<string | null>(null);
  const [closingOutcome, setClosingOutcome] = useState<CloseOutcome | null>(null);
  const justificationId = useId();
  const refusalErrorId = useId();

  const busy = accept.isPending || refuse.isPending || close.isPending;
  const canAct = canConduct && status === 'FORWARDED';
  const canClose = canConduct && (status === 'IN_PROGRESS' || status === 'AGREEMENT_PENDING');

  // Each action resets the others, so the block shows the outcome of the last one only.
  function startAccept() {
    refuse.reset();
    close.reset();
    accept.mutate(id);
  }

  function startRefusal() {
    accept.reset();
    close.reset();
    setRefusing(true);
  }

  function submitRefusal() {
    const result = validate(RefuseMediationRequest, { justification });
    if (result.errors !== null) {
      setRefusalError(result.errors.justification);
      return;
    }
    setRefusalError(null);
    refuse.mutate(
      { mediationId: id, body: result.data },
      {
        onSuccess: () => {
          setRefusing(false);
          setJustification('');
        },
      },
    );
  }

  function startClose(outcome: CloseOutcome) {
    accept.reset();
    refuse.reset();
    setClosingOutcome(outcome);
  }

  function confirmClose(outcome: CloseOutcome) {
    close.mutate(
      { mediationId: id, body: { outcome } },
      { onSuccess: () => setClosingOutcome(null) },
    );
  }

  const successMessage = accept.isSuccess
    ? 'Mediação aceita.'
    : refuse.isSuccess
      ? 'Mediação recusada.'
      : close.isSuccess
        ? 'Mediação encerrada.'
        : null;

  const failure = accept.isError
    ? accept.error
    : refuse.isError
      ? refuse.error
      : close.isError
        ? close.error
        : null;

  return (
    <article className="flex flex-col gap-3 rounded-lg border p-4">
      <p className="font-semibold">{mediationStatusLabels[status]}</p>

      {responseDeadlineAt !== null ? (
        <p className="text-sm text-muted-foreground">
          {`Prazo de resposta: ${formatDateTime(responseDeadlineAt)}`}
          {status === 'FORWARDED' ? ` (${formatCountdown(responseDeadlineAt)})` : null}
        </p>
      ) : null}
      {startedAt !== null ? (
        <p className="text-sm text-muted-foreground">
          {`Iniciada em ${formatDateTime(startedAt)}`}
        </p>
      ) : null}
      {closedAt !== null ? (
        <p className="text-sm text-muted-foreground">
          {`Encerrada em ${formatDateTime(closedAt)}`}
        </p>
      ) : null}
      {mediatorId === null ? (
        <p className="text-sm text-muted-foreground">Mediador não definido</p>
      ) : null}

      {status === 'REFUSED' && refusalJustification !== null ? (
        <div className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Motivo da recusa:</span>
          <p className="whitespace-pre-wrap">{refusalJustification}</p>
        </div>
      ) : null}

      {canAct ? (
        refusing ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor={justificationId}>Justificativa da recusa</Label>
            <Textarea
              id={justificationId}
              value={justification}
              aria-invalid={refusalError !== null}
              aria-describedby={refusalError !== null ? refusalErrorId : undefined}
              onChange={(event) => {
                setJustification(event.target.value);
                setRefusalError(null);
              }}
            />
            <span className="text-xs text-muted-foreground">
              {`${justification.length}/${JUSTIFICATION_MAX_LENGTH} caracteres`}
            </span>
            {refusalError !== null ? (
              <p id={refusalErrorId} role="alert" className="text-sm text-destructive">
                {refusalError}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button type="button" disabled={busy} onClick={submitRefusal}>
                {refuse.isPending ? 'Enviando…' : 'Confirmar recusa'}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setRefusing(false);
                  setJustification('');
                  setRefusalError(null);
                }}
              >
                Cancelar
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={busy} onClick={startAccept}>
              {accept.isPending ? 'Enviando…' : 'Aceitar mediação'}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={startRefusal}>
              Recusar mediação
            </Button>
          </div>
        )
      ) : null}

      {canClose ? (
        closingOutcome !== null ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm">Confirmar?</span>
            <Button
              type="button"
              disabled={busy}
              onClick={() => {
                confirmClose(closingOutcome);
              }}
            >
              {close.isPending ? 'Enviando…' : 'Sim'}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setClosingOutcome(null);
              }}
            >
              Cancelar
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={busy}
              onClick={() => {
                startClose('AGREEMENT');
              }}
            >
              Encerrar com acordo
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                startClose('NO_AGREEMENT');
              }}
            >
              Encerrar sem acordo
            </Button>
          </div>
        )
      ) : null}

      {failure !== null ? (
        <Alert variant="destructive">
          <AlertDescription>
            {messageForError(
              failure,
              'Não foi possível registrar sua resposta à mediação. Tente de novo.',
            )}
          </AlertDescription>
        </Alert>
      ) : null}
      {successMessage !== null ? (
        <p role="status" className="text-sm">
          {successMessage}
        </p>
      ) : null}
    </article>
  );
}
