import { useId } from 'react';

import {
  CLIMATE_SCORE_MAX,
  CLIMATE_SCORE_MIN,
  type ClimateQuestionResult,
  type ClimateSurveyResults,
  type ClimateSurveySummary,
} from '@residencia/contracts';

import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
import { SectionHeader } from '@/components/section-header';
import { SurfaceCard } from '@/components/surface-card';
import { Skeleton } from '@/components/ui/skeleton';
import { messageForError } from '@/lib/error-messages';

import { useClimateSurveyResults } from '../queries';

const INSUFFICIENT = 'Dados insuficientes';

/** One cycle's aggregated results; the API decides what may be shown, this only renders it. */
export function ClimateResults({ survey }: { survey: ClimateSurveySummary }) {
  const headingId = useId();
  const results = useClimateSurveyResults(survey.id);

  return (
    <SurfaceCard as="section" padding="lg" aria-labelledby={headingId}>
      <SectionHeader title={`Resultados: ${survey.title}`} titleId={headingId} bordered />
      {results.isPending && (
        <SkeletonGroup className="flex flex-col gap-3">
          <Skeleton className="h-40 w-full" />
        </SkeletonGroup>
      )}
      {results.isError && (
        <QueryError
          message={messageForError(
            results.error,
            'Não foi possível carregar os resultados. Use o botão Tentar de novo.',
          )}
          onRetry={() => void results.refetch()}
        />
      )}
      {results.isSuccess && <Outcome results={results.data} />}
    </SurfaceCard>
  );
}

function Outcome({ results }: { results: ClimateSurveyResults }) {
  if (results.outcome === 'NOT_CLOSED') {
    return (
      <p className="text-sm text-muted-foreground">
        Os resultados aparecem depois do encerramento do ciclo.
      </p>
    );
  }
  if (results.outcome === 'INSUFFICIENT_DATA') {
    return (
      <p className="text-sm">
        <strong>{INSUFFICIENT}.</strong> O ciclo teve {results.survey.respondents}{' '}
        {results.survey.respondents === 1 ? 'resposta' : 'respostas'}; são precisas pelo menos{' '}
        {results.minimumRespondents} para mostrar resultados sem expor ninguém.
      </p>
    );
  }
  return (
    <ol className="flex flex-col gap-6">
      {results.questions.map((question) => (
        <li key={question.id} className="flex flex-col gap-2">
          <h3 className="font-medium">
            {question.position}. {question.prompt}
          </h3>
          <QuestionResult question={question} />
        </li>
      ))}
    </ol>
  );
}

function QuestionResult({ question }: { question: ClimateQuestionResult }) {
  const { average, distribution, comments } = question;
  if (question.answerType === 'TEXT') {
    if (comments === null) return <p className="text-sm text-muted-foreground">{INSUFFICIENT}</p>;
    return (
      <>
        <p className="text-sm text-muted-foreground">
          Em ordem alfabética e sem ligação com as notas.
        </p>
        <ul className="flex flex-col gap-2">
          {comments.map((comment, index) => (
            <li
              key={index}
              className="rounded-(--radius-control) border border-(--border-subtle) bg-(--surface-subtle) px-3 py-2 text-sm whitespace-pre-line"
            >
              {comment}
            </li>
          ))}
        </ul>
      </>
    );
  }
  if (average === null || distribution === null) {
    return <p className="text-sm text-muted-foreground">{INSUFFICIENT}</p>;
  }
  return (
    <>
      <p className="text-sm">
        Média{' '}
        <strong className="text-base tabular-nums">
          {average.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </strong>{' '}
        de {CLIMATE_SCORE_MAX}
      </p>
      <table className="w-full max-w-md text-sm tabular-nums">
        <caption className="sr-only">Respostas por nota</caption>
        <thead>
          <tr>
            <th scope="row" className="py-1 text-left font-normal text-muted-foreground">
              Nota
            </th>
            {distribution.map((_, index) => (
              <th key={index} scope="col" className="py-1 font-medium">
                {CLIMATE_SCORE_MIN + index}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row" className="py-1 text-left font-normal text-muted-foreground">
              Respostas
            </th>
            {distribution.map((count, index) => (
              <td key={index} className="py-1 text-center">
                {count}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </>
  );
}
