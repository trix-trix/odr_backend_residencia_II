import { useId, useState, type FormEvent, type ReactNode } from 'react';

import {
  SATISFACTION_COMMENT_MAX_LENGTH,
  SATISFACTION_SCORE_MAX,
  SATISFACTION_SCORE_MIN,
  SubmitSatisfactionRequest,
  type AccountResponse,
  type SatisfactionResponse,
  type TicketResponse,
} from '@residencia/contracts';
import { StarIcon } from 'lucide-react';

import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useSubmitTicketSatisfaction, useTicketSatisfaction } from '@/features/tickets/queries';
import { messageForError } from '@/lib/error-messages';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { validate } from '@/lib/validate';

const CARD_CLASS = 'min-w-0 rounded-xl border bg-card p-4 shadow-sm sm:p-5';
const SCORES = Array.from(
  { length: SATISFACTION_SCORE_MAX - SATISFACTION_SCORE_MIN + 1 },
  (_, index) => SATISFACTION_SCORE_MIN + index,
);

/** The survey opens when the chamado is resolved; before that nothing is requested. */
export function TicketSatisfactionPanel({
  ticket,
  account,
}: {
  ticket: TicketResponse;
  account: AccountResponse;
}) {
  const open = ticket.status === 'RESOLVED' || ticket.status === 'CLOSED';
  const survey = useTicketSatisfaction(ticket.id, open);
  if (!open) return null;

  // A failed background refetch keeps the cached survey, so a half-written answer is not lost.
  if (survey.data === undefined) {
    if (survey.isError) {
      return (
        <QueryError
          message={messageForError(
            survey.error,
            'Não foi possível carregar a pesquisa de satisfação. Use o botão Tentar de novo.',
          )}
          onRetry={() => void survey.refetch()}
        />
      );
    }
    return (
      <SkeletonGroup className={cn(CARD_CLASS, 'flex flex-col gap-3')}>
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-10 w-full" />
      </SkeletonGroup>
    );
  }
  if (survey.data === null) return null;

  const consumer = account.kind === 'CONSUMER';
  // The staff aside titles its blocks one level below the consumer page.
  const heading = consumer ? 'h2' : 'h3';

  if (survey.data.status === 'ANSWERED') {
    return (
      <SurveyCard heading={heading}>
        <Answer survey={survey.data} />
        {consumer ? (
          <p role="status" className="text-sm text-muted-foreground">
            Obrigado pela sua avaliação.
          </p>
        ) : null}
      </SurveyCard>
    );
  }

  return (
    <SurveyCard heading={heading}>
      {consumer ? (
        <SurveyForm key={ticket.id} ticketId={ticket.id} />
      ) : (
        <p className="text-sm text-muted-foreground">Aguardando resposta do consumidor.</p>
      )}
    </SurveyCard>
  );
}

function SurveyCard({ heading: Heading, children }: { heading: 'h2' | 'h3'; children: ReactNode }) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className={cn(CARD_CLASS, 'flex flex-col gap-4', Heading === 'h2' && 'consumer-survey')}
    >
      <Heading id={headingId} className="text-base font-semibold">
        Pesquisa de satisfação
      </Heading>
      {children}
    </section>
  );
}

function Stars({ score }: { score: number }) {
  return (
    <span aria-hidden="true" className="flex gap-0.5">
      {SCORES.map((value) => (
        <StarIcon
          key={value}
          className={cn(
            'size-5',
            value <= score ? 'fill-(--brand-accent-ink) text-(--brand-accent-ink)' : 'text-border',
          )}
        />
      ))}
    </span>
  );
}

function Answer({ survey }: { survey: SatisfactionResponse }) {
  return (
    <div className="flex flex-col gap-3">
      {survey.score !== null ? (
        <div className="flex flex-wrap items-center gap-2">
          <Stars score={survey.score} />
          <p className="font-medium">{`${survey.score} de ${SATISFACTION_SCORE_MAX}`}</p>
        </div>
      ) : null}
      {survey.comment ? <p className="break-words whitespace-pre-wrap">{survey.comment}</p> : null}
      {survey.answeredAt ? (
        <p className="text-sm text-muted-foreground">
          Respondida em{' '}
          <time dateTime={survey.answeredAt}>{formatDateTime(survey.answeredAt)}</time>
        </p>
      ) : null}
    </div>
  );
}

function SurveyForm({ ticketId }: { ticketId: string }) {
  const id = useId();
  const submit = useSubmitTicketSatisfaction(ticketId);
  const [score, setScore] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [scoreError, setScoreError] = useState<string | null>(null);

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = comment.trim();
    const result = validate(SubmitSatisfactionRequest, {
      score,
      ...(trimmed === '' ? {} : { comment: trimmed }),
    });
    if (result.errors !== null) {
      // The textarea's maxLength keeps the comment valid, so only the score can be missing.
      setScoreError(`Selecione uma nota de ${SATISFACTION_SCORE_MIN} a ${SATISFACTION_SCORE_MAX}.`);
      return;
    }
    setScoreError(null);
    submit.mutate(result.data);
  }

  return (
    <form noValidate onSubmit={send} className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Avalie o atendimento deste chamado (opcional). Use 1 para a menor avaliação e 5 para a
        maior.
      </p>
      <div className="flex flex-col gap-1.5">
        <fieldset
          role="radiogroup"
          aria-labelledby={`${id}-score`}
          aria-invalid={scoreError ? true : undefined}
          aria-describedby={scoreError ? `${id}-score-error` : undefined}
        >
          <legend id={`${id}-score`} className="mb-1.5 text-sm font-medium">
            Nota
          </legend>
          <div className="flex flex-wrap gap-2">
            {SCORES.map((value) => (
              <label
                key={value}
                className={cn(
                  'flex min-w-12 cursor-pointer flex-col items-center gap-1 rounded-lg border px-3 py-2 text-sm hover:bg-muted has-[:focus-visible]:border-ring has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50',
                  score === value && 'border-primary bg-primary/10',
                )}
              >
                <input
                  type="radio"
                  name={`${id}-score`}
                  value={value}
                  checked={score === value}
                  aria-label={`Nota ${value}`}
                  className="sr-only"
                  onChange={() => {
                    setScore(value);
                    setScoreError(null);
                  }}
                />
                <StarIcon
                  aria-hidden="true"
                  className={cn(
                    'size-5',
                    score !== null && value <= score
                      ? 'fill-(--brand-accent-ink) text-(--brand-accent-ink)'
                      : 'text-muted-foreground',
                  )}
                />
                <span aria-hidden="true">{value}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {scoreError ? (
          <p id={`${id}-score-error`} role="alert" className="text-sm text-destructive">
            {scoreError}
          </p>
        ) : null}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-comment`}>Comentário (opcional)</Label>
        <Textarea
          id={`${id}-comment`}
          rows={3}
          maxLength={SATISFACTION_COMMENT_MAX_LENGTH}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
        />
        <p className="text-sm text-muted-foreground">
          {`${comment.length} de ${SATISFACTION_COMMENT_MAX_LENGTH} caracteres`}
        </p>
      </div>
      {submit.isError ? (
        <Alert variant="destructive">
          <AlertDescription>
            {messageForError(submit.error, 'Não foi possível enviar sua avaliação. Tente de novo.')}
          </AlertDescription>
        </Alert>
      ) : null}
      <div>
        <Button type="submit" disabled={submit.isPending}>
          {submit.isPending ? 'Enviando…' : 'Enviar avaliação'}
        </Button>
      </div>
    </form>
  );
}
