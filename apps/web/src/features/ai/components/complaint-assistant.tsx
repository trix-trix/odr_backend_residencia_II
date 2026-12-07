import { useEffect, useId, useRef, useState } from 'react';
import { SparklesIcon } from 'lucide-react';

import { detectOffensiveLanguage, type ComplaintAssistResponse } from '@residencia/contracts';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import type { RegistrationValues } from '@/features/tickets/registration/state';
import { messageForError } from '@/lib/error-messages';
import { ticketTypeLabels } from '@/lib/labels';

import { useAiEnabled, useComplaintAssist } from '../queries';
import { ModerationAlert } from './moderation-alert';

const ASSIST_FAILED = 'Não foi possível usar o assistente agora.';

/**
 * The optional assistant on "Informar problema". It runs only when the consumer asks, can be
 * turned off for the whole registration, and changes nothing until the consumer applies a
 * suggestion: the text and the category are separate choices, and both can be discarded.
 */
export function ComplaintAssistant({
  values,
  optedOut,
  onOptOutChange,
  onApply,
  autoTriggerKey = 0,
  onModerationBlockChange,
}: {
  values: Pick<RegistrationValues, 'problem' | 'proposedSolution' | 'categoryId' | 'type'>;
  optedOut: boolean;
  onOptOutChange: (optedOut: boolean) => void;
  onApply: (patch: Partial<RegistrationValues>) => void;
  /** Incrementing this triggers an automatic AI review (e.g. when offensive text blocks continuing). */
  autoTriggerKey?: number;
  /** Notifies the parent wizard whether the current text is blocked by AI moderation. */
  onModerationBlockChange?: (blocked: boolean) => void;
}) {
  const enabled = useAiEnabled();
  if (!enabled) return null;
  return (
    <AssistantPanel
      values={values}
      optedOut={optedOut}
      onOptOutChange={onOptOutChange}
      onApply={onApply}
      autoTriggerKey={autoTriggerKey}
      onModerationBlockChange={onModerationBlockChange}
    />
  );
}

function AssistantPanel({
  values,
  optedOut,
  onOptOutChange,
  onApply,
  autoTriggerKey = 0,
  onModerationBlockChange,
}: Parameters<typeof ComplaintAssistant>[0]) {
  const id = useId();
  const assist = useComplaintAssist();
  const [suggestion, setSuggestion] = useState<ComplaintAssistResponse | null>(null);
  const [textApplied, setTextApplied] = useState(false);
  const [classificationApplied, setClassificationApplied] = useState(false);
  const [reviewedProblem, setReviewedProblem] = useState<string | null>(null);
  const lastTriggerRef = useRef(0);

  function startAssist() {
    const problemSnapshot = values.problem;
    const request = values.proposedSolution.trim();
    assist.mutate(
      {
        problem: problemSnapshot,
        ...(request === '' ? {} : { request }),
      },
      {
        onSuccess: (result) => {
          setReviewedProblem(problemSnapshot);
          setTextApplied(false);
          setClassificationApplied(false);
          setSuggestion(result);
        },
      },
    );
  }

  function run() {
    setSuggestion(null);
    setTextApplied(false);
    setClassificationApplied(false);
    startAssist();
  }

  useEffect(() => {
    if (autoTriggerKey > 0 && autoTriggerKey !== lastTriggerRef.current) {
      lastTriggerRef.current = autoTriggerKey;
      if (!optedOut && values.problem.trim() !== '' && !assist.isPending) {
        startAssist();
      }
    }
  });

  // Notify parent when AI moderation blocks the current unedited text.
  const problemUnchanged = reviewedProblem !== null && values.problem === reviewedProblem;
  const aiRequiresResolution =
    !textApplied &&
    problemUnchanged &&
    suggestion !== null &&
    (suggestion.moderation.status === 'BLOCKED' ||
      (suggestion.moderation.status === 'CAUTION' &&
        detectOffensiveLanguage(values.problem).hasOffense));

  useEffect(() => {
    onModerationBlockChange?.(aiRequiresResolution);
  }, [aiRequiresResolution, onModerationBlockChange]);

  function changeOptOut(checked: boolean) {
    onOptOutChange(checked);
    if (checked) {
      setSuggestion(null);
      assist.reset();
    }
  }

  const blocked = suggestion?.moderation.status === 'BLOCKED';
  const offersClassification =
    suggestion !== null &&
    ((suggestion.suggestedCategoryId !== null &&
      suggestion.suggestedCategoryId !== values.categoryId) ||
      suggestion.suggestedTicketType !== values.type);

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="mt-6 flex flex-col gap-3 rounded-xl border bg-muted/20 p-4"
    >
      <div className="flex items-center gap-2">
        <SparklesIcon aria-hidden="true" className="size-4 text-(--brand-accent-ink)" />
        <h3 id={`${id}-title`} className="font-semibold">
          Assistente de IA (opcional)
        </h3>
      </div>
      <p className="text-sm text-muted-foreground">
        Revisa a clareza do seu relato e sugere a categoria e o tipo do registro. Antes da análise,
        CPF, CNPJ, e-mail, telefone e números de cartão são ocultados. Nada muda sem a sua
        confirmação.
      </p>
      <div className="flex items-center gap-2">
        <Checkbox
          id={`${id}-opt-out`}
          checked={optedOut}
          onCheckedChange={(checked) => changeOptOut(checked)}
        />
        <Label htmlFor={`${id}-opt-out`} className="font-normal">
          Não quero usar o assistente de IA neste registro
        </Label>
      </div>

      {optedOut ? null : (
        <>
          <Button
            type="button"
            variant="outline"
            className="w-fit gap-2"
            disabled={values.problem.trim() === '' || assist.isPending}
            onClick={() => void run()}
          >
            <SparklesIcon aria-hidden="true" />
            {assist.isPending ? 'Analisando…' : 'Revisar com IA'}
          </Button>

          {assist.isError ? (
            <Alert variant="destructive">
              <AlertDescription>
                {messageForError(assist.error, ASSIST_FAILED)} Você pode continuar o registro
                normalmente, sem o assistente.
              </AlertDescription>
            </Alert>
          ) : null}

          {suggestion !== null ? (
            <div className="flex flex-col gap-3 rounded-lg border bg-background p-3">
              <ModerationAlert
                moderation={suggestion.moderation}
                blockedTitle="Relato bloqueado pela moderação"
                cautionTitle="Revise seu relato"
              />

              {blocked || textApplied ? null : (
                <div className="flex flex-col gap-2">
                  <h4 className="text-sm font-semibold">Sugestão de texto</h4>
                  <dl className="flex flex-col gap-2 text-sm">
                    <div>
                      <dt className="text-muted-foreground">Problema</dt>
                      <dd className="break-words whitespace-pre-wrap">
                        {suggestion.improvedProblem}
                      </dd>
                    </div>
                    {suggestion.improvedRequest !== null ? (
                      <div>
                        <dt className="text-muted-foreground">Solução esperada</dt>
                        <dd className="break-words whitespace-pre-wrap">
                          {suggestion.improvedRequest}
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        onApply({
                          problem: suggestion.improvedProblem,
                          ...(suggestion.improvedRequest === null
                            ? {}
                            : { proposedSolution: suggestion.improvedRequest }),
                        });
                        setTextApplied(true);
                      }}
                    >
                      Aplicar sugestão
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setSuggestion(null)}
                    >
                      Descartar
                    </Button>
                  </div>
                </div>
              )}
              {textApplied ? (
                <p role="status" className="text-sm text-muted-foreground">
                  Sugestão aplicada. Você ainda pode editar o texto.
                </p>
              ) : null}

              {offersClassification && !classificationApplied ? (
                <div className="flex flex-col gap-2 border-t pt-3">
                  <p className="text-sm">
                    {suggestion.suggestedCategoryName !== null ? (
                      <>
                        Categoria sugerida: <strong>{suggestion.suggestedCategoryName}</strong>
                        {' · '}
                      </>
                    ) : null}
                    Tipo sugerido:{' '}
                    <strong>{ticketTypeLabels[suggestion.suggestedTicketType]}</strong>
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="w-fit"
                    onClick={() => {
                      onApply({
                        type: suggestion.suggestedTicketType,
                        ...(suggestion.suggestedCategoryId === null
                          ? {}
                          : { categoryId: suggestion.suggestedCategoryId }),
                      });
                      setClassificationApplied(true);
                    }}
                  >
                    Usar categoria e tipo sugeridos
                  </Button>
                </div>
              ) : null}
              {classificationApplied ? (
                <p role="status" className="text-sm text-muted-foreground">
                  Categoria e tipo aplicados. Você pode trocá-los na próxima etapa.
                </p>
              ) : null}

              {suggestion.notes.length > 0 ? (
                <div className="flex flex-col gap-1 border-t pt-3">
                  <h4 className="text-sm font-semibold">Dicas para o seu relato</h4>
                  <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-muted-foreground">
                    {suggestion.notes.map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <p className="text-xs text-muted-foreground">
                Sugestão gerada por IA. Pode conter erros: confira antes de aplicar.
              </p>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
