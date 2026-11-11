import {
  CreateAgreementRequest,
  NoAgreementReason,
  type AccountResponse,
  type AgreementResponse,
} from '@residencia/contracts';
import { useId, useState, type FormEvent } from 'react';

import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import {
  useAnswerAgreement,
  useCreateAgreement,
  useRecordNoAgreement,
  useTicketAgreements,
} from '@/features/mediation/queries';
import { messageForError } from '@/lib/error-messages';
import { formatDateTime } from '@/lib/format';
import { agreementPartyLabels, agreementStatusLabels, noAgreementReasonLabels } from '@/lib/labels';
import { hasPermission } from '@/lib/permissions';
import { validate } from '@/lib/validate';

const TERMS_MAX_LENGTH = 5000;
const TermsRequest = CreateAgreementRequest.pick({ terms: true });

interface AgreementPanelProps {
  ticketId: string;
  account: AccountResponse;
}

export function AgreementPanel({ ticketId, account }: AgreementPanelProps) {
  const { data, error, isPending, isError, refetch } = useTicketAgreements(ticketId);
  const canFormalize = hasPermission(account, 'MEDIATION_FORMALIZE');
  const isConsumer = account.kind === 'CONSUMER';

  if (isPending) {
    return (
      <SkeletonGroup className="flex flex-col gap-3">
        <Skeleton className="h-32 w-full" />
      </SkeletonGroup>
    );
  }

  if (isError) {
    return (
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Acordo</h2>
        <QueryError
          message={messageForError(
            error,
            'Não foi possível carregar o acordo. Use o botão Tentar de novo.',
          )}
          onRetry={() => {
            void refetch();
          }}
        />
      </section>
    );
  }

  if (data.length === 0 && !canFormalize) {
    return null;
  }

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">Acordo</h2>

      {data.map((agreement) => (
        <AgreementItem
          key={agreement.id}
          ticketId={ticketId}
          agreement={agreement}
          canAnswer={isConsumer && canConsumerAnswer(agreement)}
        />
      ))}

      {canFormalize ? (
        <>
          <NewAgreementForm ticketId={ticketId} />
          <NoAgreementForm ticketId={ticketId} />
        </>
      ) : null}
    </section>
  );
}

/** Only the consumer's own unanswered acceptance on a pending agreement can be answered. */
function canConsumerAnswer(agreement: AgreementResponse): boolean {
  return (
    agreement.status === 'PENDING' &&
    agreement.acceptances.some((acceptance) => {
      return acceptance.party === 'CONSUMER' && acceptance.accepted === null;
    })
  );
}

function acceptanceLabel(accepted: boolean | null): string {
  if (accepted === true) return 'Aceitou';
  if (accepted === false) return 'Recusou';
  return 'Aguardando';
}

function AgreementItem({
  ticketId,
  agreement,
  canAnswer,
}: {
  ticketId: string;
  agreement: AgreementResponse;
  canAnswer: boolean;
}) {
  const answer = useAnswerAgreement(ticketId);
  // true: accepting is being confirmed; false: refusing is; null: neither.
  const [confirming, setConfirming] = useState<boolean | null>(null);

  function send(accepted: boolean) {
    setConfirming(null);
    // The hash ties the answer to the exact terms the consumer read.
    answer.mutate({
      agreementId: agreement.id,
      body: { accepted, termsHash: agreement.termsHash },
    });
  }

  return (
    <article className="flex flex-col gap-3 rounded-xl bg-card p-4 text-sm text-card-foreground ring-1 ring-foreground/10">
      <span className="text-base font-medium">{agreementStatusLabels[agreement.status]}</span>
      <span className="text-muted-foreground">
        {`Prazo para aceitar: ${formatDateTime(agreement.acceptanceDeadlineAt)}`}
      </span>
      {agreement.effectiveAt !== null ? (
        <span className="text-muted-foreground">
          {`Em vigor desde ${formatDateTime(agreement.effectiveAt)}`}
        </span>
      ) : null}

      <div className="flex flex-col gap-1">
        <h3 className="font-medium">Termos</h3>
        <p className="rounded-lg bg-muted p-3 whitespace-pre-wrap break-words">{agreement.terms}</p>
      </div>

      <div className="flex flex-col gap-1">
        <h3 className="font-medium">Aceites</h3>
        <ul className="flex flex-col gap-1">
          {agreement.acceptances.map((acceptance) => (
            <li key={acceptance.party}>
              {`${agreementPartyLabels[acceptance.party]}: ${acceptanceLabel(acceptance.accepted)}`}
            </li>
          ))}
        </ul>
      </div>

      {canAnswer ? (
        confirming === null ? (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setConfirming(true)}>Aceitar acordo</Button>
            <Button variant="outline" onClick={() => setConfirming(false)}>
              Recusar acordo
            </Button>
          </div>
        ) : (
          <ConfirmButtons
            disabled={answer.isPending}
            onConfirm={() => send(confirming)}
            onCancel={() => setConfirming(null)}
          />
        )
      ) : null}

      {answer.isSuccess ? (
        <p role="status" className="text-sm">
          Sua resposta foi registrada.
        </p>
      ) : null}
      {answer.isError ? (
        <Alert variant="destructive">
          <AlertDescription>
            {messageForError(
              answer.error,
              'Não foi possível registrar sua resposta ao acordo. Tente de novo.',
            )}
          </AlertDescription>
        </Alert>
      ) : null}
    </article>
  );
}

function ConfirmButtons({
  disabled,
  onConfirm,
  onCancel,
}: {
  disabled: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span>Confirmar?</span>
      <Button size="sm" disabled={disabled} onClick={onConfirm}>
        Sim
      </Button>
      <Button size="sm" variant="outline" disabled={disabled} onClick={onCancel}>
        Cancelar
      </Button>
    </div>
  );
}

/** Today as `AAAA-MM-DD` in local time, the format `<input type="date">` uses. */
function localToday(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function deadlineProblem(day: string): string | undefined {
  if (day === '') return 'Escolha uma data.';
  return day < localToday(new Date()) ? 'Escolha uma data de hoje em diante.' : undefined;
}

/** The deadline is the close of the chosen local day, not its start. */
function endOfLocalDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  return new Date(year, month - 1, date, 23, 59, 59).toISOString();
}

interface NewAgreementErrors {
  terms?: string | undefined;
  deadline?: string | undefined;
}

function NewAgreementForm({ ticketId }: { ticketId: string }) {
  const id = useId();
  const create = useCreateAgreement(ticketId);
  const [terms, setTerms] = useState('');
  const [deadline, setDeadline] = useState('');
  const [errors, setErrors] = useState<NewAgreementErrors>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const termsResult = validate(TermsRequest, { terms });
    const deadlineError = deadlineProblem(deadline);
    setErrors({ terms: termsResult.errors?.terms, deadline: deadlineError });
    if (termsResult.errors !== null || deadlineError !== undefined) {
      return;
    }
    create.mutate(
      { terms: termsResult.data.terms, acceptanceDeadlineAt: endOfLocalDay(deadline) },
      {
        onSuccess: () => {
          setTerms('');
          setDeadline('');
        },
      },
    );
  }

  return (
    // noValidate: the browser's min check would block the submit before our message shows.
    <form
      noValidate
      onSubmit={handleSubmit}
      className="flex flex-col gap-4 rounded-xl p-4 ring-1 ring-foreground/10"
    >
      <h3 className="font-medium">Registrar acordo</h3>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-terms`}>Termos do acordo</Label>
        <Textarea
          id={`${id}-terms`}
          rows={5}
          value={terms}
          aria-invalid={errors.terms ? true : undefined}
          aria-describedby={errors.terms ? `${id}-terms-error` : undefined}
          onChange={(event) => setTerms(event.target.value)}
        />
        <div className="flex items-start justify-between gap-3 text-sm text-muted-foreground">
          {errors.terms ? (
            <p id={`${id}-terms-error`} role="alert" className="text-destructive">
              {errors.terms}
            </p>
          ) : (
            <span />
          )}
          <span className="shrink-0">{`${terms.length} de ${TERMS_MAX_LENGTH} caracteres`}</span>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-deadline`}>Aceitar até</Label>
        <Input
          id={`${id}-deadline`}
          type="date"
          min={localToday(new Date())}
          value={deadline}
          aria-invalid={errors.deadline ? true : undefined}
          aria-describedby={errors.deadline ? `${id}-deadline-error` : undefined}
          onChange={(event) => setDeadline(event.target.value)}
        />
        {errors.deadline ? (
          <p id={`${id}-deadline-error`} role="alert" className="text-sm text-destructive">
            {errors.deadline}
          </p>
        ) : null}
      </div>

      {create.isSuccess ? (
        <p role="status" className="text-sm">
          Acordo registrado.
        </p>
      ) : null}
      {create.isError ? (
        <Alert variant="destructive">
          <AlertDescription>
            {messageForError(
              create.error,
              'Não foi possível propor o acordo. Os dados continuam aqui; tente de novo.',
            )}
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="flex justify-end">
        <Button type="submit" disabled={create.isPending}>
          Registrar acordo
        </Button>
      </div>
    </form>
  );
}

function NoAgreementForm({ ticketId }: { ticketId: string }) {
  const id = useId();
  const record = useRecordNoAgreement(ticketId);
  const [reason, setReason] = useState<NoAgreementReason | ''>('');
  const [confirming, setConfirming] = useState(false);

  function confirm() {
    setConfirming(false);
    if (reason !== '') {
      record.mutate({ reason });
    }
  }

  return (
    <div className="flex flex-col gap-4 rounded-xl p-4 ring-1 ring-foreground/10">
      <h3 className="font-medium">Registrar ausência de acordo</h3>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-reason`}>Motivo</Label>
        <NativeSelect
          id={`${id}-reason`}
          value={reason}
          onChange={(event) => {
            const value = event.target.value;
            setReason(value === '' ? '' : NoAgreementReason.parse(value));
            setConfirming(false);
          }}
        >
          <option value="">Escolha…</option>
          {NoAgreementReason.options.map((option) => (
            <option key={option} value={option}>
              {noAgreementReasonLabels[option]}
            </option>
          ))}
        </NativeSelect>
      </div>

      {confirming ? (
        <ConfirmButtons
          disabled={record.isPending}
          onConfirm={confirm}
          onCancel={() => setConfirming(false)}
        />
      ) : (
        <Button className="w-fit" disabled={reason === ''} onClick={() => setConfirming(true)}>
          Registrar ausência de acordo
        </Button>
      )}

      {record.isSuccess ? (
        <p role="status" className="text-sm">
          Ausência de acordo registrada.
        </p>
      ) : null}
      {record.isError ? (
        <Alert variant="destructive">
          <AlertDescription>
            {messageForError(
              record.error,
              'Não foi possível registrar o resultado. Os dados continuam aqui; tente de novo.',
            )}
          </AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
