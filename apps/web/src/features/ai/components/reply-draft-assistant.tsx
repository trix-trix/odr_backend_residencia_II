import { useId, useState } from 'react';
import { SparklesIcon } from 'lucide-react';

import { AiReplyTone } from '@residencia/contracts';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { messageForError } from '@/lib/error-messages';

import { AI_REVIEW_NOTICE, replyToneLabels } from '../labels';
import { useAiEnabled, useReplyDraft } from '../queries';
import { ModerationAlert } from './moderation-alert';

const DRAFT_FAILED =
  'Não foi possível gerar o rascunho agora. Escreva a resposta normalmente ou tente de novo.';

/**
 * A reply draft in the tone staff choose. It only ever reaches the reply field when staff press
 * "Usar no campo de resposta", and nothing is sent until they send the reply themselves.
 */
export function ReplyDraftAssistant({
  ticketId,
  onInsert,
  compact = false,
}: {
  ticketId: string;
  onInsert: (draft: string) => void;
  compact?: boolean;
}) {
  const enabled = useAiEnabled();
  if (!enabled) return null;
  return <DraftPanel ticketId={ticketId} onInsert={onInsert} compact={compact} />;
}

function DraftPanel({
  ticketId,
  onInsert,
  compact = false,
}: {
  ticketId: string;
  onInsert: (draft: string) => void;
  compact?: boolean;
}) {
  const id = useId();
  const generate = useReplyDraft(ticketId);
  const [tone, setTone] = useState<AiReplyTone>('EMPATHETIC');
  const [inserted, setInserted] = useState(false);
  const result = generate.data;
  const blocked = result?.moderation.status === 'BLOCKED';

  const panel = (
    <section
      aria-labelledby={`${id}-title`}
      className="flex flex-col gap-3 rounded-lg border bg-muted/20 p-3 sm:p-4"
    >
      <h3 id={`${id}-title`} className="flex items-center gap-2 font-semibold">
        <SparklesIcon aria-hidden="true" className="size-4 text-(--brand-accent-ink)" />
        Rascunho assistido por IA
      </h3>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-tone`}>Tom da resposta</Label>
          <NativeSelect
            id={`${id}-tone`}
            value={tone}
            onChange={(event) => setTone(AiReplyTone.parse(event.target.value))}
          >
            {AiReplyTone.options.map((value) => (
              <NativeSelectOption key={value} value={value}>
                {replyToneLabels[value]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={generate.isPending}
          onClick={() => {
            setInserted(false);
            generate.mutate(tone);
          }}
        >
          {generate.isPending ? 'Gerando…' : result ? 'Gerar outro rascunho' : 'Gerar rascunho'}
        </Button>
      </div>

      {generate.isError ? (
        <Alert variant="destructive">
          <AlertDescription>{messageForError(generate.error, DRAFT_FAILED)}</AlertDescription>
        </Alert>
      ) : null}

      {result ? (
        <div className="flex flex-col gap-3">
          <ModerationAlert moderation={result.moderation} blockedTitle="Rascunho bloqueado" />
          <p
            aria-label="Rascunho gerado"
            className="rounded-lg border bg-background p-3 text-sm break-words whitespace-pre-wrap"
          >
            {result.draft}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={blocked}
              onClick={() => {
                onInsert(result.draft);
                setInserted(true);
              }}
            >
              Usar no campo de resposta
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                generate.reset();
                setInserted(false);
              }}
            >
              Descartar
            </Button>
          </div>
          {inserted ? (
            <p role="status" className="text-sm text-muted-foreground">
              Rascunho copiado para o campo de resposta. Revise e edite antes de enviar.
            </p>
          ) : null}
        </div>
      ) : null}
      <p className="text-xs text-muted-foreground">
        {AI_REVIEW_NOTICE} O rascunho substitui o texto do campo de resposta e nunca é enviado
        sozinho.
      </p>
    </section>
  );

  if (!compact) return panel;
  return (
    <Popover>
      <PopoverTrigger render={<Button type="button" size="sm" variant="outline" />}>
        <SparklesIcon aria-hidden />
        Assistência por IA
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Assistência por IA"
        className="max-h-[min(70dvh,32rem)] w-[min(28rem,calc(100vw-2rem))] overflow-y-auto p-0"
      >
        {panel}
      </PopoverContent>
    </Popover>
  );
}
