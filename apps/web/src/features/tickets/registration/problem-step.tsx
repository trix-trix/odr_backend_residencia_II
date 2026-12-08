import { MessageSquareIcon, ShieldAlertIcon } from 'lucide-react';
import { useId } from 'react';

import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

import { type StepProps, TICKET_PROBLEM_MAX_LENGTH, TICKET_TYPE_OPTIONS } from './state';

export function ProblemStep({ values, errors, onChange }: StepProps) {
  const id = useId();
  const typeGroupName = `${id}-type`;
  const typeErrorId = `${id}-type-error`;
  const fieldId = `${id}-problem`;
  const counterId = `${id}-problem-counter`;
  const errorId = `${id}-problem-error`;
  // The error is only described when present, so the id never points at nothing.
  const typeError = errors.type;
  const problemError = errors.problem;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <h2 className="text-lg font-semibold">Informar problema</h2>
        <p className="text-sm text-muted-foreground">
          Escolha o tipo de registro e conte o que aconteceu, com datas e valores. Escreva sobre os
          fatos: esta é a base do seu caso.
        </p>
      </div>

      {/* Native radios sharing one `name`: the browser handles arrow-key movement within the group. */}
      <fieldset
        aria-invalid={typeError ? true : undefined}
        aria-describedby={typeError ? typeErrorId : undefined}
        className="flex flex-col gap-2"
      >
        <legend className="mb-1 text-sm font-medium">Tipo de registro</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {TICKET_TYPE_OPTIONS.map((option) => (
            <Label
              key={option.value}
              className="consumer-choice items-start gap-3 rounded-xl border p-4 leading-normal font-normal"
            >
              <input
                type="radio"
                name={typeGroupName}
                value={option.value}
                checked={values.type === option.value}
                onChange={() => onChange({ type: option.value })}
                className="mt-0.5 size-4 accent-primary"
              />
              <span className="flex flex-col gap-1">
                <span className="consumer-icon">
                  {option.value === 'DENUNCIA' ? (
                    <ShieldAlertIcon aria-hidden />
                  ) : (
                    <MessageSquareIcon aria-hidden />
                  )}
                </span>
                <span className="text-sm font-medium">{option.label}</span>
                <span className="text-sm text-muted-foreground">{option.description}</span>
              </span>
            </Label>
          ))}
        </div>
        {typeError && (
          <p id={typeErrorId} role="alert" className="text-sm text-destructive">
            {typeError}
          </p>
        )}
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={fieldId}>Descreva o problema</Label>
        <Textarea
          id={fieldId}
          name="problem"
          rows={5}
          placeholder="Ex.: fiz uma compra e o produto não chegou na data combinada."
          maxLength={TICKET_PROBLEM_MAX_LENGTH}
          value={values.problem}
          onChange={(event) => onChange({ problem: event.target.value })}
          aria-invalid={problemError ? true : undefined}
          aria-describedby={[counterId, problemError && errorId].filter(Boolean).join(' ')}
        />
        <p id={counterId} className="text-right text-sm text-muted-foreground">
          {values.problem.length} de {TICKET_PROBLEM_MAX_LENGTH} caracteres
        </p>
        {problemError && (
          <p id={errorId} role="alert" className="text-sm text-destructive">
            {problemError}
          </p>
        )}
      </div>
    </section>
  );
}
