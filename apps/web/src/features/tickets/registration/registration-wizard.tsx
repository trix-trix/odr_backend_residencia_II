import { useCallback, useEffect, useRef, useState } from 'react';

import { CheckIcon } from 'lucide-react';
import { detectOffensiveLanguage } from '@residencia/contracts';

import { PageHeader } from '@/components/page-header';
import { SurfaceCard } from '@/components/surface-card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ComplaintAssistant } from '@/features/ai/components/complaint-assistant';
import { useCategories } from '@/features/catalog/queries';
import { messageForError } from '@/lib/error-messages';
import { toFormFailure } from '@/lib/form-errors';
import type { FieldErrors } from '@/lib/validate';

import { useCreateTicket } from '../queries';
import { CancelRegistrationDialog } from './cancel-registration-dialog';
import { CategoryStep } from './category-step';
import { DetailsStep } from './details-step';
import { MediaStep } from './media-step';
import { ProblemStep } from './problem-step';
import { RegistrationSuccess } from './registration-success';
import { ReviewStep } from './review-step';
import {
  REGISTRATION_STEPS,
  STEP_TITLES,
  emptyRegistration,
  toCreateRequest,
  validateAll,
  validateStep,
  type RegistrationStep,
  type RegistrationValues,
} from './state';
import { useAttachmentUploads } from './use-attachment-uploads';

const SUBMIT_FAILED =
  'Não foi possível enviar sua reclamação. Os dados continuam nesta tela; tente novamente em instantes.';

interface Created {
  ticketId: string;
  trackingCode: string;
  notice: string;
}

function Stepper({ current }: { current: RegistrationStep }) {
  const currentIndex = REGISTRATION_STEPS.indexOf(current);
  return (
    <div className="consumer-progress">
      <p className="consumer-caption">
        Etapa {currentIndex + 1} de {REGISTRATION_STEPS.length}
      </p>
      <ol aria-label="Etapas" className="consumer-stepper">
        {REGISTRATION_STEPS.map((step, index) => (
          <li
            key={step}
            aria-current={index === currentIndex ? 'step' : undefined}
            data-done={index < currentIndex}
          >
            <span className="consumer-step-number">
              {index + 1}
              {index < currentIndex && <CheckIcon aria-hidden className="consumer-step-check" />}
            </span>{' '}
            <span className="consumer-step-label">{STEP_TITLES[step]}</span>
            {index < currentIndex && <span className="sr-only">Concluída</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}

function WizardRun({
  anonymous,
  onCancel,
  onViewTicket,
  onRegisterAnother,
}: {
  anonymous: boolean;
  onCancel: () => void;
  onViewTicket: (ticketId: string) => void;
  onRegisterAnother: () => void;
}) {
  const [step, setStep] = useState<RegistrationStep>('problem');
  const [values, setValues] = useState<RegistrationValues>(emptyRegistration);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [files, setFiles] = useState<File[]>([]);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  // Kept for the whole run, so going back to the first step does not offer the assistant again.
  const [aiOptOut, setAiOptOut] = useState(false);
  const [aiTriggerKey, setAiTriggerKey] = useState(0);
  const [aiModerationBlocked, setAiModerationBlocked] = useState(false);
  const handleModerationBlockChange = useCallback((blocked: boolean) => {
    setAiModerationBlocked(blocked);
  }, []);

  const categoriesQuery = useCategories();
  const categories = categoriesQuery.data ?? [];
  const createTicket = useCreateTicket();
  const uploads = useAttachmentUploads(files);
  const stepRef = useRef<HTMLDivElement>(null);
  // Bumped when validation fails, so focus moves once the errors are on screen.
  const [invalidAttempt, setInvalidAttempt] = useState(0);

  // Moves focus to the new step so a screen reader announces it.
  useEffect(() => {
    stepRef.current?.focus();
  }, [step]);

  // After a failed "Continuar", focus goes to the first field with a problem. This runs
  // after the step effect, so it wins when the step changed too.
  useEffect(() => {
    if (invalidAttempt === 0) return;
    const invalid = stepRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    // A group of radios marks the fieldset; the person lands on its first option.
    const target = invalid?.matches('fieldset')
      ? invalid.querySelector<HTMLElement>('input:not(:disabled)')
      : invalid;
    target?.focus();
  }, [invalidAttempt]);

  const stepIndex = REGISTRATION_STEPS.indexOf(step);
  const categoryName = categories.find((category) => category.id === values.categoryId)?.name;

  function handleChange(patch: Partial<RegistrationValues>) {
    setValues((current) => ({ ...current, ...patch }));
    setErrors((current) =>
      Object.fromEntries(Object.entries(current).filter(([field]) => !Object.hasOwn(patch, field))),
    );
  }

  function goBack() {
    const previous = REGISTRATION_STEPS[stepIndex - 1];
    if (previous) setStep(previous);
  }

  const OFFENSE_BLOCK_MESSAGE =
    'O relato contém linguagem ofensiva ou ameaças. Aprove a sugestão da IA ou reescreva o texto sem ofensas para continuar.';

  function goNext() {
    const stepErrors = validateStep(step, values);
    if (step === 'problem' && !stepErrors.problem) {
      const offense = detectOffensiveLanguage(values.problem);
      if (offense.hasOffense || aiModerationBlocked) {
        stepErrors.problem = offense.warnings[0]
          ? `${offense.warnings[0]} Aprove a sugestão da IA ou reescreva o texto sem ofensas para continuar.`
          : OFFENSE_BLOCK_MESSAGE;
        if (aiOptOut) setAiOptOut(false);
        setAiTriggerKey((count) => count + 1);
      }
    }
    if (step === 'details') {
      if (!stepErrors.details && detectOffensiveLanguage(values.details).hasOffense) {
        stepErrors.details = OFFENSE_BLOCK_MESSAGE;
      }
      if (
        !stepErrors.proposedSolution &&
        detectOffensiveLanguage(values.proposedSolution).hasOffense
      ) {
        stepErrors.proposedSolution = OFFENSE_BLOCK_MESSAGE;
      }
    }
    setErrors(stepErrors);
    const next = REGISTRATION_STEPS[stepIndex + 1];
    if (Object.keys(stepErrors).length > 0) setInvalidAttempt((count) => count + 1);
    else if (next) setStep(next);
  }

  async function submit() {
    const validation = validateAll(values);
    if (validation.firstInvalidStep !== null) {
      setErrors(validation.errors);
      setStep(validation.firstInvalidStep);
      setInvalidAttempt((count) => count + 1);
      return;
    }
    setSubmitError(null);
    try {
      const result = await createTicket.mutateAsync(toCreateRequest(values));
      setCreated({
        ticketId: result.ticket.id,
        trackingCode: result.trackingCode,
        notice: result.trackingCodeNotice,
      });
      // The registration stands even if an attachment fails; the success screen shows which.
      void uploads.start(result.ticket.id);
    } catch (error) {
      const failure = toFormFailure(error, SUBMIT_FAILED);
      setSubmitError(messageForError(error, SUBMIT_FAILED));
      setErrors(failure.fieldErrors);
    }
  }

  if (created !== null) {
    return (
      <RegistrationSuccess
        trackingCode={created.trackingCode}
        notice={created.notice}
        anonymous={anonymous}
        uploads={uploads.items}
        onRetryUpload={(index) => void uploads.retry(index)}
        onViewTicket={() => onViewTicket(created.ticketId)}
        onRegisterAnother={onRegisterAnother}
      />
    );
  }

  const isReview = step === 'review';

  return (
    <section className="consumer-stack consumer-wizard">
      <PageHeader
        title="Nova reclamação"
        description="Registre uma reclamação ou denúncia e acompanhe pelo portal."
      />
      <Stepper current={step} />

      <SurfaceCard padding="none" className="consumer-form-panel consumer-stack">
        <div ref={stepRef} tabIndex={-1} className="min-w-0 outline-none">
          {step === 'problem' && (
            <>
              <ProblemStep values={values} errors={errors} onChange={handleChange} />
              <ComplaintAssistant
                values={values}
                optedOut={aiOptOut}
                onOptOutChange={setAiOptOut}
                onApply={handleChange}
                autoTriggerKey={aiTriggerKey}
                onModerationBlockChange={handleModerationBlockChange}
              />
            </>
          )}
          {step === 'category' && (
            <CategoryStep
              values={values}
              errors={errors}
              onChange={handleChange}
              categories={categories}
              loading={categoriesQuery.isPending}
              loadError={
                categoriesQuery.error
                  ? messageForError(
                      categoriesQuery.error,
                      'Não foi possível carregar as categorias. Use o botão Tentar de novo.',
                    )
                  : null
              }
              onRetry={() => void categoriesQuery.refetch()}
            />
          )}
          {step === 'details' && (
            <DetailsStep values={values} errors={errors} onChange={handleChange} />
          )}
          {step === 'media' && <MediaStep files={files} onChange={setFiles} />}
          {step === 'review' && (
            <ReviewStep
              values={values}
              files={files}
              categoryName={categoryName ?? null}
              errors={errors}
              onEdit={setStep}
            />
          )}
        </div>

        {submitError !== null && (
          <Alert variant="destructive">
            <AlertDescription>{submitError}</AlertDescription>
          </Alert>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-(--border-subtle) pt-4">
          <div className="flex gap-3">
            <Button type="button" variant="outline" disabled={stepIndex === 0} onClick={goBack}>
              Voltar
            </Button>
            <Button type="button" variant="ghost" onClick={() => setCancelOpen(true)}>
              Cancelar
            </Button>
          </div>
          {isReview ? (
            <Button type="button" disabled={createTicket.isPending} onClick={() => void submit()}>
              {createTicket.isPending ? 'Enviando…' : 'Enviar reclamação'}
            </Button>
          ) : (
            <Button type="button" onClick={goNext}>
              Continuar
            </Button>
          )}
        </div>
      </SurfaceCard>

      <CancelRegistrationDialog
        open={cancelOpen}
        anonymous={anonymous}
        onConfirm={onCancel}
        onKeepEditing={() => setCancelOpen(false)}
      />
    </section>
  );
}

/** "Nova reclamação": the steps, then the result. Registering another starts a fresh run. */
export function RegistrationWizard({
  anonymous,
  onCancel,
  onViewTicket,
}: {
  anonymous: boolean;
  onCancel: () => void;
  onViewTicket: (ticketId: string) => void;
}) {
  const [run, setRun] = useState(0);
  // A new key remounts every piece of state, so the upload hook starts over too.
  return (
    <WizardRun
      key={run}
      anonymous={anonymous}
      onCancel={onCancel}
      onViewTicket={onViewTicket}
      onRegisterAnother={() => setRun((n) => n + 1)}
    />
  );
}
