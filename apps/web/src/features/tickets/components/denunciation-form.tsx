import { useState, type FormEvent } from 'react';
import { ShieldAlert } from 'lucide-react';

import type { SubmitTicketResponse } from '@residencia/contracts';

import { SkeletonGroup } from '@/components/loading';
import { PageHeading } from '@/components/page-heading';
import { QueryError } from '@/components/query-error';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useCategories } from '@/features/catalog/queries';
import { useCreateTicket } from '@/features/tickets/queries';
import { RegistrationSuccess } from '@/features/tickets/registration/registration-success';
import { messageForError } from '@/lib/error-messages';

export function DenunciationForm({
  anonymous,
  onViewTicket,
  onCancel,
}: {
  anonymous: boolean;
  onViewTicket: (ticketId: string) => void;
  onCancel: () => void;
}) {
  const categories = useCategories();
  const submit = useCreateTicket();

  const [categoryId, setCategoryId] = useState('');
  const [problem, setProblem] = useState('');
  const [details, setDetails] = useState('');
  const [incidentDate, setIncidentDate] = useState('');
  const [involved, setInvolved] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<SubmitTicketResponse | null>(null);

  if (submitted) {
    return (
      <RegistrationSuccess
        trackingCode={submitted.trackingCode}
        notice={submitted.trackingCodeNotice}
        anonymous={anonymous}
        uploads={[]}
        onRetryUpload={() => {}}
        onViewTicket={() => onViewTicket(submitted.ticket.id)}
        onRegisterAnother={
          anonymous
            ? undefined
            : () => {
                setSubmitted(null);
                setCategoryId('');
                setProblem('');
                setDetails('');
                setIncidentDate('');
                setInvolved('');
              }
        }
      />
    );
  }

  if (categories.isPending) {
    return (
      <SkeletonGroup label="Carregando formulário de denúncia…" className="flex flex-col gap-4">
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-40 w-full" />
      </SkeletonGroup>
    );
  }

  if (categories.error) {
    return (
      <QueryError
        message={messageForError(
          categories.error,
          'Não foi possível carregar as categorias. Tente novamente.',
        )}
        onRetry={() => void categories.refetch()}
      />
    );
  }

  const activeCategories = (categories.data ?? []).filter((item) => item.enabled);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedProblem = problem.trim();
    if (!categoryId) {
      setValidationError('Selecione uma categoria para a denúncia.');
      return;
    }
    if (!trimmedProblem) {
      setValidationError('Descreva o resumo da denúncia.');
      return;
    }
    setValidationError(null);

    try {
      const response = await submit.mutateAsync({
        type: 'DENUNCIA',
        categoryId,
        problem: trimmedProblem,
        details: details.trim() ? details.trim() : undefined,
        incidentDate: incidentDate ? incidentDate : undefined,
        involved: involved.trim() ? involved.trim() : undefined,
      });
      setSubmitted(response);
    } catch {
      // Handled via submit.error below.
    }
  }

  const errorMessage =
    validationError ??
    (submit.error
      ? messageForError(submit.error, 'Não foi possível registrar sua denúncia. Tente novamente.')
      : null);

  return (
    <div className="consumer-stack consumer-wizard">
      <PageHeading
        title="Canal de denúncias"
        className="consumer-page-title"
        description="Relate condutas irregulares, fraudes ou violações com sigilo garantido."
      />

      <Alert>
        <ShieldAlert className="h-4 w-4" aria-hidden="true" />
        <AlertTitle>Sigilo e confidencialidade</AlertTitle>
        <AlertDescription>
          Sua denúncia é restrita à equipe autorizada de Compliance e Ouvidoria. Atendentes comuns
          não têm acesso a este relato.
          {anonymous
            ? ' Você está registrando de forma anônima; guarde o código gerado ao final para acompanhar.'
            : ''}
        </AlertDescription>
      </Alert>

      <Card className="consumer-surface py-0 ring-0">
        <CardContent className="consumer-form-panel">
          <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-5" noValidate>
            <div className="flex flex-col gap-2">
              <Label htmlFor="denunciation-category">Categoria da denúncia</Label>
              <select
                id="denunciation-category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                required
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
              >
                <option value="">Selecione uma categoria</option>
                {activeCategories.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="denunciation-problem">Resumo da denúncia</Label>
              <Input
                id="denunciation-problem"
                value={problem}
                onChange={(e) => setProblem(e.target.value)}
                maxLength={255}
                required
                placeholder="Ex.: Suspeita de conflito de interesses ou conduta irregular"
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="denunciation-details">Relato detalhado (opcional)</Label>
              <Textarea
                id="denunciation-details"
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                rows={5}
                placeholder="Descreva o que aconteceu, onde ocorreu e quais evidências existem."
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor="denunciation-date">Data aproximada do ocorrido (opcional)</Label>
                <Input
                  id="denunciation-date"
                  type="date"
                  value={incidentDate}
                  onChange={(e) => setIncidentDate(e.target.value)}
                />
              </div>

              <div className="flex flex-col gap-2">
                <Label htmlFor="denunciation-involved">
                  Pessoas ou áreas envolvidas (opcional)
                </Label>
                <Input
                  id="denunciation-involved"
                  value={involved}
                  onChange={(e) => setInvolved(e.target.value)}
                  maxLength={500}
                  placeholder="Nomes, cargos ou setores envolvidos"
                />
              </div>
            </div>

            {errorMessage ? (
              <Alert variant="destructive">
                <AlertDescription>{errorMessage}</AlertDescription>
              </Alert>
            ) : null}

            <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-4">
              <Button type="button" variant="outline" onClick={onCancel}>
                Cancelar
              </Button>
              <Button type="submit" disabled={submit.isPending}>
                {submit.isPending ? 'Enviando denúncia…' : 'Registrar denúncia'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
