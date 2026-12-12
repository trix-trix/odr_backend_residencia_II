import { TriangleAlertIcon } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';

import {
  CLIMATE_SCORE_MIN,
  CLIMATE_SURVEY_MIN_RESPONDENTS,
  CLIMATE_TEXT_MAX_LENGTH,
  type ClimateAnswerItem,
  type CurrentClimateSurvey,
} from '@residencia/contracts';

import { SkeletonGroup } from '@/components/loading';
import { PageHeader } from '@/components/page-header';
import { QueryError } from '@/components/query-error';
import { SectionHeader } from '@/components/section-header';
import { SurfaceCard } from '@/components/surface-card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useCurrentClimateSurvey, useSubmitClimateSurvey } from '@/features/climate/queries';
import { ApiRequestError } from '@/lib/api/client';
import { messageForError } from '@/lib/error-messages';

type OpenSurvey = NonNullable<CurrentClimateSurvey['survey']>;

/** The agreement scale, from CLIMATE_SCORE_MIN (1) up to 5. */
const SCALE = [
  'Discordo totalmente',
  'Discordo',
  'Nem concordo nem discordo',
  'Concordo',
  'Concordo totalmente',
];

const MISSING = 'Responda esta pergunta.';

export function ClimateSurveyPage() {
  const current = useCurrentClimateSurvey();

  return (
    <div className="consumer-stack staff-admin">
      <PageHeader
        title="Pesquisa de clima"
        description={`Suas notas são gravadas sem o seu nome; à parte, fica registrado só que você respondeu, para ninguém responder duas vezes. Os resultados aparecem somados, depois do encerramento e com pelo menos ${CLIMATE_SURVEY_MIN_RESPONDENTS} respostas.`}
      />

      {current.isPending && (
        <SkeletonGroup className="flex flex-col gap-4">
          <Skeleton className="h-96 w-full" />
        </SkeletonGroup>
      )}

      {current.isError && (
        <QueryError
          message={messageForError(
            current.error,
            'Não foi possível carregar a pesquisa. Use o botão Tentar de novo.',
          )}
          onRetry={() => void current.refetch()}
        />
      )}

      {current.isSuccess && !current.data.survey && (
        <SurfaceCard variant="subtle" padding="none">
          <Empty>
            <EmptyHeader>
              <EmptyTitle>Nenhuma pesquisa de clima aberta agora.</EmptyTitle>
              <EmptyDescription>Quando a gestão abrir um ciclo, ele aparece aqui.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        </SurfaceCard>
      )}

      {current.isSuccess && current.data.survey && current.data.answered && (
        <SurfaceCard variant="subtle" padding="none">
          <Empty role="status">
            <EmptyHeader>
              <EmptyTitle>Obrigado por responder.</EmptyTitle>
              <EmptyDescription>
                Sua resposta a “{current.data.survey.title}” foi registrada. Cada pessoa responde
                uma vez por ciclo.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </SurfaceCard>
      )}

      {current.isSuccess && current.data.survey && !current.data.answered && (
        <AnswerForm survey={current.data.survey} onReload={() => void current.refetch()} />
      )}
    </div>
  );
}

function AnswerForm({ survey, onReload }: { survey: OpenSurvey; onReload: () => void }) {
  const id = useId();
  const submit = useSubmitClimateSurvey();
  const [scores, setScores] = useState<Record<string, number>>({});
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [missing, setMissing] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [refused, setRefused] = useState(false);

  const answer = (questionId: string, value: { score: number } | { text: string }) => {
    if ('score' in value) setScores((old) => ({ ...old, [questionId]: value.score }));
    else setTexts((old) => ({ ...old, [questionId]: value.text }));
    setMissing((old) => old.filter((other) => other !== questionId));
  };

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Empty text is not an answer: the API skips it too.
    const items = survey.questions.flatMap((question): ClimateAnswerItem[] => {
      const score = scores[question.id];
      const text = texts[question.id]?.trim();
      if (question.answerType === 'SCORE') {
        return score === undefined ? [] : [{ questionId: question.id, score }];
      }
      return text ? [{ questionId: question.id, text }] : [];
    });
    const answered = new Set(items.map((item) => item.questionId));
    const unanswered = survey.questions
      .filter((question) => question.required && !answered.has(question.id))
      .map((question) => question.id);
    setMissing(unanswered);
    if (unanswered.length > 0) return;

    setFormError(null);
    setRefused(false);
    submit.mutate(
      { surveyId: survey.id, body: { items } },
      {
        onError: (error) => {
          const conflict = error instanceof ApiRequestError && error.status === 409;
          setRefused(conflict);
          setFormError(
            conflict
              ? 'Este ciclo não aceita mais a sua resposta: você já respondeu ou ele foi encerrado.'
              : messageForError(error, 'Não foi possível enviar suas respostas. Tente de novo.'),
          );
        },
      },
    );
  }

  return (
    <form noValidate onSubmit={send} className="flex flex-col gap-6">
      {formError && (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>{formError}</span>
            {refused && (
              <Button type="button" variant="outline" size="sm" onClick={onReload}>
                Atualizar a página
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      <SurfaceCard as="section" padding="lg" aria-labelledby={`${id}-title`}>
        <SectionHeader
          title={survey.title}
          titleId={`${id}-title`}
          description="Para cada frase, escolha de 1 (discordo totalmente) a 5 (concordo totalmente)."
          bordered
        />
        <ol className="flex flex-col gap-8">
          {survey.questions.map((question) => {
            const base = `${id}-${question.position}`;
            const error = missing.includes(question.id) ? `${base}-error` : undefined;
            const title = `${question.position}. ${question.prompt}`;
            return (
              <li key={question.id} className="flex flex-col gap-3">
                {question.answerType === 'SCORE' ? (
                  <>
                    <p id={`${base}-prompt`} className="font-medium">
                      {title}
                    </p>
                    <RadioGroup
                      aria-labelledby={`${base}-prompt`}
                      aria-describedby={error}
                      className="grid gap-2 sm:grid-cols-5"
                      onValueChange={(value) => answer(question.id, { score: Number(value) })}
                    >
                      {SCALE.map((label, offset) => {
                        const score = CLIMATE_SCORE_MIN + offset;
                        return (
                          <label
                            key={score}
                            className="flex cursor-pointer items-center gap-2 rounded-(--radius-control) border border-(--border-subtle) px-3 py-2 text-sm has-[[data-checked]]:border-primary"
                          >
                            <RadioGroupItem
                              value={score}
                              aria-labelledby={`${base}-${score}`}
                              aria-invalid={error ? true : undefined}
                            />
                            <span id={`${base}-${score}`}>
                              <span className="font-semibold tabular-nums">{score}</span> {label}
                            </span>
                          </label>
                        );
                      })}
                    </RadioGroup>
                  </>
                ) : (
                  <>
                    <Label htmlFor={`${base}-text`} className="font-medium">
                      {question.required ? title : `${title} (opcional)`}
                    </Label>
                    <div
                      id={`${base}-warning`}
                      className="flex gap-2 rounded-(--radius-control) border border-(--status-warn-border) bg-(--status-warn-bg) px-3 py-2 text-sm text-(--status-warn-ink)"
                    >
                      <TriangleAlertIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                      <p>
                        O que você escrever pode identificar você. Evite nomes, datas e detalhes que
                        só você conhece.
                      </p>
                    </div>
                    <Textarea
                      id={`${base}-text`}
                      rows={4}
                      maxLength={CLIMATE_TEXT_MAX_LENGTH}
                      value={texts[question.id] ?? ''}
                      aria-invalid={error ? true : undefined}
                      aria-describedby={[`${base}-warning`, error].filter(Boolean).join(' ')}
                      onChange={(event) => answer(question.id, { text: event.target.value })}
                    />
                  </>
                )}
                {error && (
                  <p id={error} role="alert" className="text-sm text-destructive">
                    {MISSING}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      </SurfaceCard>

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-(--border-subtle) pt-4">
        <Button type="submit" disabled={submit.isPending}>
          {submit.isPending ? 'Enviando…' : 'Enviar respostas'}
        </Button>
      </div>
    </form>
  );
}
