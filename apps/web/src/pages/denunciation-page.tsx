import { useNavigate } from '@tanstack/react-router';
import { ShieldAlert } from 'lucide-react';

import { PageHeading } from '@/components/page-heading';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useAnonymousRegistration, useSession } from '@/features/auth/queries';
import { DenunciationForm } from '@/features/tickets/components/denunciation-form';
import { messageForError } from '@/lib/error-messages';

export function DenunciationPage() {
  const { data: session } = useSession();
  const startAnonymous = useAnonymousRegistration();
  const navigate = useNavigate();

  const account = session?.account ?? null;

  if (!account) {
    return (
      <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
        <PageHeading
          title="Canal de denúncias"
          description="Envie um relato sigiloso para a equipe de Compliance e Ouvidoria."
        />

        <Alert>
          <ShieldAlert className="h-4 w-4" aria-hidden="true" />
          <AlertTitle>Você pode denunciar sem se identificar</AlertTitle>
          <AlertDescription>
            Ao escolher o modo anônimo, você recebe um código único de acompanhamento ao final do
            registro. Nenhuma informação pessoal é coletada.
          </AlertDescription>
        </Alert>

        {startAnonymous.error ? (
          <Alert variant="destructive">
            <AlertDescription>
              {messageForError(
                startAnonymous.error,
                'Não foi possível iniciar o acesso anônimo. Tente novamente.',
              )}
            </AlertDescription>
          </Alert>
        ) : null}

        <Card>
          <CardContent className="flex flex-col gap-3 pt-6">
            <Button
              type="button"
              disabled={startAnonymous.isPending}
              onClick={() => void startAnonymous.mutateAsync()}
            >
              {startAnonymous.isPending
                ? 'Iniciando acesso anônimo…'
                : 'Registrar denúncia anonimamente'}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => void navigate({ to: '/entrar' })}
            >
              Entrar na minha conta
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (account.kind !== 'CONSUMER') {
    return (
      <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
        <PageHeading
          title="Canal de denúncias"
          description="O registro de denúncias é exclusivo para contas de cidadão ou acesso anônimo."
        />
        <Button type="button" variant="outline" onClick={() => void navigate({ to: '/atendimentos' })}>
          Voltar para atendimentos
        </Button>
      </div>
    );
  }

  return (
    <DenunciationForm
      anonymous={account.anonymous}
      onCancel={() => void navigate({ to: '/reclamacoes' })}
      onViewTicket={(ticketId) =>
        void navigate({ to: '/reclamacoes/$ticketId', params: { ticketId } })
      }
    />
  );
}
