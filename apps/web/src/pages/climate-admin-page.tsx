import { useId, useState, type FormEvent } from 'react';

import {
  CLIMATE_SURVEY_MIN_RESPONDENTS,
  CLIMATE_TITLE_MAX_LENGTH,
  CreateClimateSurveyRequest,
  type ClimateSurveySummary,
  type SurveyStatus,
} from '@residencia/contracts';

import { SkeletonGroup } from '@/components/loading';
import { MetaLine } from '@/components/meta-line';
import { PageHeader } from '@/components/page-header';
import { QueryError } from '@/components/query-error';
import { SectionHeader } from '@/components/section-header';
import { StatusPill, type StatusTone } from '@/components/status-pill';
import { SurfaceCard } from '@/components/surface-card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Empty, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { ClimateResults } from '@/features/climate/components/climate-results';
import {
  useChangeClimateSurvey,
  useClimateSurveys,
  useCreateClimateSurvey,
} from '@/features/climate/queries';
import { messageForError } from '@/lib/error-messages';
import { formatDate } from '@/lib/format';
import { validate } from '@/lib/validate';

const STATUS: Record<SurveyStatus, { label: string; tone: StatusTone }> = {
  DRAFT: { label: 'Rascunho', tone: 'neutral' },
  OPEN: { label: 'Aberto', tone: 'success' },
  CLOSED: { label: 'Encerrado', tone: 'info' },
};

type Verb = 'open' | 'close';

const ACTIONS: Record<
  Verb,
  { button: string; question: string; explain: string; confirm: string }
> = {
  open: {
    button: 'Abrir',
    question: 'Abrir o ciclo',
    explain:
      'Os funcionários poderão responder até você encerrar. Só um ciclo fica aberto por vez.',
    confirm: 'Abrir ciclo',
  },
  close: {
    button: 'Encerrar',
    question: 'Encerrar o ciclo',
    explain: `Ninguém mais poderá responder e o ciclo não reabre. Os resultados aparecem se houver pelo menos ${CLIMATE_SURVEY_MIN_RESPONDENTS} respostas.`,
    confirm: 'Encerrar ciclo',
  },
};

export function ClimateAdminPage() {
  const id = useId();
  const surveys = useClimateSurveys();
  const change = useChangeClimateSurvey();
  const [selected, setSelected] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<{ survey: ClimateSurveySummary; verb: Verb } | null>(
    null,
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const shown = surveys.data?.find((survey) => survey.id === selected);

  function confirm() {
    if (!confirming) return;
    setActionError(null);
    change.mutate(
      { surveyId: confirming.survey.id, verb: confirming.verb },
      {
        onError: (error) =>
          setActionError(
            messageForError(error, 'Não foi possível concluir a ação. Tente de novo.'),
          ),
        onSettled: () => setConfirming(null),
      },
    );
  }

  return (
    <div className="consumer-stack staff-admin">
      <PageHeader
        title="Gestão do clima"
        description={`Crie um ciclo, abra para os funcionários responderem e encerre para ver os resultados. Eles aparecem só somados e com pelo menos ${CLIMATE_SURVEY_MIN_RESPONDENTS} respostas.`}
      />

      <CreateCycle />

      {actionError && (
        <Alert variant="destructive">
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      )}

      <SurfaceCard as="section" padding="lg" aria-labelledby={`${id}-cycles`}>
        <SectionHeader title="Ciclos" titleId={`${id}-cycles`} bordered />
        {surveys.isPending && (
          <SkeletonGroup className="flex flex-col gap-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </SkeletonGroup>
        )}
        {surveys.isError && (
          <QueryError
            message={messageForError(
              surveys.error,
              'Não foi possível carregar os ciclos. Use o botão Tentar de novo.',
            )}
            onRetry={() => void surveys.refetch()}
          />
        )}
        {surveys.isSuccess && surveys.data.length === 0 && (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>Nenhum ciclo criado ainda.</EmptyTitle>
            </EmptyHeader>
          </Empty>
        )}
        {surveys.isSuccess && surveys.data.length > 0 && (
          <ul className="flex flex-col divide-y divide-(--border-subtle)">
            {surveys.data.map((survey) => {
              const titleId = `${id}-${survey.id}`;
              const verb: Verb | null =
                survey.status === 'DRAFT' ? 'open' : survey.status === 'OPEN' ? 'close' : null;
              return (
                <li
                  key={survey.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 id={titleId} className="font-medium">
                        {survey.title}
                      </h3>
                      <StatusPill tone={STATUS[survey.status].tone}>
                        {STATUS[survey.status].label}
                      </StatusPill>
                    </div>
                    <MetaLine
                      items={[
                        `${survey.respondents} ${survey.respondents === 1 ? 'resposta' : 'respostas'}`,
                        `Criado em ${formatDate(survey.createdAt)}`,
                        survey.openedAt && `Aberto em ${formatDate(survey.openedAt)}`,
                        survey.closedAt && `Encerrado em ${formatDate(survey.closedAt)}`,
                      ]}
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {verb && (
                      <Button
                        size="sm"
                        variant={verb === 'close' ? 'outline' : 'default'}
                        aria-describedby={titleId}
                        onClick={() => setConfirming({ survey, verb })}
                      >
                        {ACTIONS[verb].button}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-describedby={titleId}
                      aria-pressed={selected === survey.id}
                      onClick={() => setSelected(survey.id)}
                    >
                      Ver resultados
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </SurfaceCard>

      {shown && <ClimateResults key={shown.id} survey={shown} />}

      <AlertDialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open && !change.isPending) setConfirming(null);
        }}
      >
        <AlertDialogContent>
          {confirming && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {ACTIONS[confirming.verb].question} “{confirming.survey.title}”?
                </AlertDialogTitle>
                <AlertDialogDescription>{ACTIONS[confirming.verb].explain}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={confirm} disabled={change.isPending}>
                  {ACTIONS[confirming.verb].confirm}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function CreateCycle() {
  const id = useId();
  const create = useCreateClimateSurvey();
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = validate(CreateClimateSurveyRequest, { title });
    if (result.errors) {
      setError(`Informe um título com até ${CLIMATE_TITLE_MAX_LENGTH} caracteres.`);
      return;
    }
    setError(null);
    setNotice(null);
    create.mutate(result.data, {
      onSuccess: (created) => {
        setTitle('');
        setNotice(`Ciclo “${created.title}” criado como rascunho.`);
      },
      onError: (failure) =>
        setError(messageForError(failure, 'Não foi possível criar o ciclo. Tente de novo.')),
    });
  }

  return (
    <SurfaceCard as="section" padding="lg" aria-labelledby={`${id}-heading`}>
      <SectionHeader
        title="Novo ciclo"
        titleId={`${id}-heading`}
        description="O ciclo começa como rascunho, com cinco frases de 1 a 5 (liderança, carga de trabalho, comunicação, pertencimento e recomendação) e um comentário opcional."
        bordered
      />
      <form noValidate onSubmit={submit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex flex-1 flex-col gap-1.5">
          <Label htmlFor={`${id}-title`}>Título do ciclo</Label>
          <Input
            id={`${id}-title`}
            value={title}
            maxLength={CLIMATE_TITLE_MAX_LENGTH}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(event) => {
              setTitle(event.target.value);
              setNotice(null);
            }}
          />
        </div>
        <Button type="submit" disabled={create.isPending}>
          {create.isPending ? 'Criando…' : 'Criar ciclo'}
        </Button>
      </form>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <div
          role="status"
          className="rounded-(--radius-control) border border-(--status-success-border) bg-(--status-success-bg) px-4 py-3 text-sm text-(--status-success-ink)"
        >
          {notice}
        </div>
      )}
    </SurfaceCard>
  );
}
