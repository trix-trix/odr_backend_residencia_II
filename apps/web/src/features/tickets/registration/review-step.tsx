import type { ReactNode } from 'react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { formatFileSize } from '@/lib/format';
import { ticketTypeLabels } from '@/lib/labels';
import type { FieldErrors } from '@/lib/validate';

import type { RegistrationStep, RegistrationValues } from './state';

/** Splits instead of using `Date`, which would move the day across time zones. */
function formatIncidentDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `${day}/${month}/${year}`;
}

function orFallback(text: string, fallback: string): string {
  return text.trim() === '' ? fallback : text;
}

function ReviewRow({
  label,
  onEdit,
  children,
}: {
  label: string;
  onEdit?: () => void;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 py-4">
      <div className="min-w-0 flex-1">
        <dt className="text-sm text-muted-foreground">{label}</dt>
        <dd className="mt-1 break-words whitespace-pre-wrap">{children}</dd>
      </div>
      {onEdit ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={`Editar ${label}`}
          onClick={onEdit}
        >
          Editar
        </Button>
      ) : null}
    </div>
  );
}

/** The last step of "Nova reclamação": a read-only summary, with a way back to each step. */
export function ReviewStep({
  values,
  files,
  categoryName,
  errors,
  onEdit,
}: {
  values: RegistrationValues;
  files: readonly File[];
  categoryName: string | null;
  errors: FieldErrors;
  onEdit: (step: RegistrationStep) => void;
}) {
  const incidentDate = values.incidentDate.trim();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-medium">Revisar informação</h2>
        <p className="text-sm text-muted-foreground">
          Confira tudo antes de enviar. Depois do envio você recebe um código para acompanhar o
          caso.
        </p>
      </div>

      {Object.keys(errors).length > 0 ? (
        <Alert variant="destructive">
          <AlertTitle>Corrija antes de enviar</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-5">
              {Object.entries(errors).map(([field, message]) => (
                <li key={field}>{message}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      <dl className="divide-y rounded-xl border px-4">
        <ReviewRow label="Tipo" onEdit={() => onEdit('problem')}>
          {ticketTypeLabels[values.type]}
        </ReviewRow>
        <ReviewRow label="Categoria" onEdit={() => onEdit('category')}>
          {categoryName ?? 'Não escolhida'}
        </ReviewRow>
        <ReviewRow label="Problema" onEdit={() => onEdit('problem')}>
          {values.problem}
        </ReviewRow>
        <ReviewRow label="Detalhes" onEdit={() => onEdit('details')}>
          {orFallback(values.details, 'Não informado')}
        </ReviewRow>
        <ReviewRow label="Data do ocorrido" onEdit={() => onEdit('details')}>
          {incidentDate === '' ? 'Não informada' : formatIncidentDate(incidentDate)}
        </ReviewRow>
        <ReviewRow label="Envolvidos" onEdit={() => onEdit('details')}>
          {orFallback(values.involved, 'Não informado')}
        </ReviewRow>
        <ReviewRow label="Solução proposta" onEdit={() => onEdit('details')}>
          {orFallback(values.proposedSolution, 'Não informada')}
        </ReviewRow>
        <ReviewRow label="Anexos" onEdit={() => onEdit('media')}>
          {files.length === 0 ? (
            'Nenhum anexo'
          ) : (
            <ul className="list-disc pl-5">
              {files.map((file, index) => (
                <li key={`${index}-${file.name}`}>
                  {file.name} ({formatFileSize(file.size)})
                </li>
              ))}
            </ul>
          )}
        </ReviewRow>
      </dl>
    </div>
  );
}
