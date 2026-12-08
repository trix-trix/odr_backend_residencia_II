import { useId, useState, type FormEvent } from 'react';

import {
  MEDIATION_DEADLINE_MAX_DAYS,
  UpdateMediationSettingsRequest,
  type MediationSettingsResponse,
} from '@residencia/contracts';

import { SkeletonGroup } from '@/components/loading';
import { PageHeader } from '@/components/page-header';
import { QueryError } from '@/components/query-error';
import { SectionHeader } from '@/components/section-header';
import { SurfaceCard } from '@/components/surface-card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useMediationSettings, useUpdateMediationSettings } from '@/features/mediation/queries';
import { ApiRequestError } from '@/lib/api/client';
import { messageForError } from '@/lib/error-messages';
import { validate } from '@/lib/validate';

const DAYS_MESSAGE = `Informe um número inteiro de dias entre 1 e ${MEDIATION_DEADLINE_MAX_DAYS}.`;

export function MediationSettingsAdminPage() {
  const settings = useMediationSettings();
  // Kept here: the form remounts on every saved version, and the notice must outlive that.
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div className="consumer-stack staff-admin">
      <PageHeader
        backLink={{ to: '/administracao', label: 'Administração' }}
        title="Prazos de mediação"
        description="Os prazos valem para as mediações encaminhadas e os acordos propostos depois de salvos."
      />

      {settings.isPending && (
        <SkeletonGroup className="flex flex-col gap-4">
          <Skeleton className="h-48 w-full" />
        </SkeletonGroup>
      )}

      {settings.isError && (
        <QueryError
          message={messageForError(
            settings.error,
            'Não foi possível carregar os prazos. Use o botão Tentar de novo.',
          )}
          onRetry={() => void settings.refetch()}
        />
      )}

      {settings.isSuccess && (
        <DeadlinesForm
          key={settings.data.version ?? 'default'}
          data={settings.data}
          notice={notice}
          onNotice={setNotice}
          onReload={() => void settings.refetch()}
        />
      )}
    </div>
  );
}

function DeadlinesForm({
  data,
  notice,
  onNotice,
  onReload,
}: {
  data: MediationSettingsResponse;
  notice: string | null;
  onNotice: (notice: string | null) => void;
  onReload: () => void;
}) {
  const id = useId();
  const update = useUpdateMediationSettings();
  const [responseDays, setResponseDays] = useState(String(data.responseDays));
  const [acceptanceDays, setAcceptanceDays] = useState(String(data.agreementAcceptanceDays));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = validate(UpdateMediationSettingsRequest, {
      responseDays: Number(responseDays),
      agreementAcceptanceDays: Number(acceptanceDays),
      ...(data.version === null ? {} : { version: data.version }),
    });
    if (result.errors) {
      setErrors(Object.fromEntries(Object.keys(result.errors).map((key) => [key, DAYS_MESSAGE])));
      return;
    }
    setErrors({});
    setFormError(null);
    setConflict(false);
    onNotice(null);
    update.mutate(result.data, {
      onSuccess: () => onNotice('Prazos salvos.'),
      onError: (error) => {
        const isConflict = error instanceof ApiRequestError && error.code === 'VERSION_CONFLICT';
        setConflict(isConflict);
        setFormError(
          isConflict
            ? 'Outra pessoa alterou os prazos antes de você. Recarregue os dados e tente de novo.'
            : messageForError(error, 'Não foi possível salvar os prazos. Tente de novo.'),
        );
      },
    });
  }

  const field = (
    name: 'responseDays' | 'agreementAcceptanceDays',
    label: string,
    help: string,
    value: string,
    onChange: (value: string) => void,
  ) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`${id}-${name}`}>{label}</Label>
      <Input
        id={`${id}-${name}`}
        type="number"
        inputMode="numeric"
        min={1}
        max={MEDIATION_DEADLINE_MAX_DAYS}
        className="max-w-32"
        value={value}
        aria-invalid={errors[name] ? true : undefined}
        aria-describedby={[`${id}-${name}-help`, errors[name] ? `${id}-${name}-error` : null]
          .filter(Boolean)
          .join(' ')}
        onChange={(event) => {
          onChange(event.target.value);
          onNotice(null);
        }}
      />
      <p id={`${id}-${name}-help`} className="text-sm text-muted-foreground">
        {help}
      </p>
      {errors[name] ? (
        <p id={`${id}-${name}-error`} role="alert" className="text-sm text-destructive">
          {errors[name]}
        </p>
      ) : null}
    </div>
  );

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-6">
      {formError && (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>{formError}</span>
            {conflict && (
              <Button type="button" variant="outline" size="sm" onClick={onReload}>
                Recarregar dados
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}
      {notice && (
        <div
          role="status"
          className="rounded-(--radius-control) border border-(--status-success-border) bg-(--status-success-bg) px-4 py-3 text-sm text-(--status-success-ink)"
        >
          {notice}
        </div>
      )}
      <SurfaceCard as="section" padding="lg">
        <SectionHeader
          title="Prazos em dias corridos"
          description="O padrão é de 10 dias para cada um."
          bordered
        />
        <div className="grid gap-6 md:grid-cols-2">
          {field(
            'responseDays',
            'Prazo para assumir uma mediação',
            'Se nenhum mediador assumir a mediação nesse prazo, ela expira e o chamado volta ao atendimento.',
            responseDays,
            setResponseDays,
          )}
          {field(
            'agreementAcceptanceDays',
            'Prazo para assinar um acordo',
            'Usado quando quem propõe o acordo não escolhe outra data.',
            acceptanceDays,
            setAcceptanceDays,
          )}
        </div>
      </SurfaceCard>
      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-(--border-subtle) pt-4">
        <Button type="submit" disabled={update.isPending}>
          {update.isPending ? 'Salvando…' : 'Salvar prazos'}
        </Button>
      </div>
    </form>
  );
}
