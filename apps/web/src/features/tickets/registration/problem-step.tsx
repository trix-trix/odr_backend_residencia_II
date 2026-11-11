import { useId } from 'react';

import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

import { type StepProps, TICKET_PROBLEM_MAX_LENGTH } from './state';

export function ProblemStep({ values, errors, onChange }: StepProps) {
  const id = useId();
  const fieldId = `${id}-problem`;
  const counterId = `${id}-problem-counter`;
  const errorId = `${id}-problem-error`;
  // The error is only described when present, so the id never points at nothing.
  const problemError = errors.problem;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <h2 className="text-lg font-semibold">Informar problema</h2>
        <p className="text-sm text-muted-foreground">
          Conte o que aconteceu, com datas e valores. Escreva sobre os fatos: esta é a base do seu
          caso.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={fieldId}>Descreva o problema</Label>
        <Textarea
          id={fieldId}
          name="problem"
          rows={5}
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
          <p id={errorId} className="text-sm text-destructive">
            {problemError}
          </p>
        )}
      </div>
    </section>
  );
}
