import { useId } from 'react';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

import { TICKET_DETAILS_MAX_LENGTH, type StepProps } from './state';

const INVOLVED_MAX_LENGTH = 500;
const PROPOSED_SOLUTION_MAX_LENGTH = 1000;

/** Today as `AAAA-MM-DD` in local time, the format `<input type="date">` uses. */
function localToday(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export function DetailsStep({ values, errors, onChange }: StepProps) {
  const id = useId();
  const incidentDateError = errors.incidentDate;

  return (
    <section className="grid min-w-0 gap-6 sm:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-1.5 sm:col-span-2">
        <h2 className="text-lg font-semibold">Adicionar detalhes</h2>
        <p className="text-sm text-muted-foreground">
          Estes campos são opcionais, mas ajudam a empresa a entender e resolver seu caso.
        </p>
      </div>

      <div className="flex min-w-0 flex-col gap-1.5 sm:col-span-2">
        <Label htmlFor={`${id}-details`}>Detalhes do ocorrido (opcional)</Label>
        <Textarea
          id={`${id}-details`}
          maxLength={TICKET_DETAILS_MAX_LENGTH}
          rows={6}
          value={values.details}
          onChange={(event) => onChange({ details: event.target.value })}
        />
        <p className="text-sm text-muted-foreground">
          {`${values.details.length} de ${TICKET_DETAILS_MAX_LENGTH} caracteres`}
        </p>
      </div>

      <div className="flex min-w-0 flex-col gap-1.5">
        <Label htmlFor={`${id}-incident-date`}>Data do ocorrido (opcional)</Label>
        <Input
          id={`${id}-incident-date`}
          type="date"
          max={localToday(new Date())}
          value={values.incidentDate}
          aria-invalid={incidentDateError ? true : undefined}
          aria-describedby={incidentDateError ? `${id}-incident-date-error` : undefined}
          onChange={(event) => onChange({ incidentDate: event.target.value })}
        />
        {incidentDateError && (
          <p id={`${id}-incident-date-error`} role="alert" className="text-sm text-destructive">
            {incidentDateError}
          </p>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-1.5">
        <Label htmlFor={`${id}-involved`}>Pessoas ou setores envolvidos (opcional)</Label>
        <Input
          id={`${id}-involved`}
          maxLength={INVOLVED_MAX_LENGTH}
          value={values.involved}
          onChange={(event) => onChange({ involved: event.target.value })}
        />
      </div>

      <div className="flex min-w-0 flex-col gap-1.5 sm:col-span-2">
        <Label htmlFor={`${id}-proposed-solution`}>Solução que você propõe (opcional)</Label>
        <Textarea
          id={`${id}-proposed-solution`}
          maxLength={PROPOSED_SOLUTION_MAX_LENGTH}
          rows={3}
          value={values.proposedSolution}
          onChange={(event) => onChange({ proposedSolution: event.target.value })}
        />
      </div>
    </section>
  );
}
