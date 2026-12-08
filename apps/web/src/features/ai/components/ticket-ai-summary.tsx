import { useId } from 'react';
import { SparklesIcon } from 'lucide-react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { messageForError } from '@/lib/error-messages';

import { AI_REVIEW_NOTICE, sentimentLabels } from '../labels';
import { useAiEnabled, useTicketSummary } from '../queries';

const SUMMARY_FAILED = 'Não foi possível gerar o resumo agora. Tente novamente em instantes.';

/** "Resumo assistido por IA": generated only when staff ask, never stored or shown to the consumer. */
export function TicketAiSummary({ ticketId }: { ticketId: string }) {
  const enabled = useAiEnabled();
  if (!enabled) return null;
  return <SummaryCard ticketId={ticketId} />;
}

function SummaryCard({ ticketId }: { ticketId: string }) {
  const titleId = useId();
  const summary = useTicketSummary(ticketId);
  const data = summary.data;

  return (
    <section
      aria-labelledby={titleId}
      className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 shadow-sm sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={titleId} className="flex items-center gap-2 font-semibold">
          <SparklesIcon aria-hidden="true" className="size-4 text-(--brand-accent-ink)" />
          Resumo assistido por IA
        </h2>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={summary.isPending}
          onClick={() => summary.mutate()}
        >
          {summary.isPending ? 'Gerando…' : data ? 'Gerar novamente' : 'Gerar resumo'}
        </Button>
      </div>

      {summary.isError ? (
        <Alert variant="destructive">
          <AlertDescription>{messageForError(summary.error, SUMMARY_FAILED)}</AlertDescription>
        </Alert>
      ) : null}

      {data ? (
        <div className="flex flex-col gap-3 text-sm">
          <p className="break-words">{data.summary}</p>
          {data.keyPoints.length > 0 ? (
            <div className="flex flex-col gap-1">
              <h3 className="font-medium">Pontos-chave</h3>
              <ul className="flex list-disc flex-col gap-1 pl-5">
                {data.keyPoints.map((point) => (
                  <li key={point} className="break-words">
                    {point}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <p className="break-words">
            <span className="font-medium">Próximo passo sugerido: </span>
            {data.suggestedNextStep}
          </p>
          <Badge variant="outline" className="w-fit">
            Sentimento do consumidor: {sentimentLabels[data.sentiment]}
          </Badge>
        </div>
      ) : summary.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          Gerando resumo…
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          Gere um resumo do caso, com pontos-chave e um próximo passo sugerido.
        </p>
      )}
      <p className="text-xs text-muted-foreground">{AI_REVIEW_NOTICE}</p>
    </section>
  );
}
