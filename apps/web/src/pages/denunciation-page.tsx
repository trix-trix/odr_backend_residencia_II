import { useNavigate } from '@tanstack/react-router';
import { ShieldAlert } from 'lucide-react';

import { PageHeader } from '@/components/page-header';
import { PublicAuth } from '@/components/public/public-ui';
import { SurfaceCard } from '@/components/surface-card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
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
      <PublicAuth
        title="Canal de denúncias"
        description="Envie um relato sigiloso para a equipe de Compliance e Ouvidoria."
        panelTitle="Relato seguro e confidencial."
        panelDescription="Você pode denunciar sem se identificar e acompanhar o caso com um código único gerado ao final."
        icon={ShieldAlert}
      >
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

        <div className="flex flex-col gap-3">
          <Button
            type="button"
            className="public-button w-full"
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
            className="public-button public-outline w-full"
            onClick={() => void navigate({ to: '/entrar' })}
          >
            Entrar na minha conta
          </Button>
        </div>
      </PublicAuth>
    );
  }

  if (account.kind !== 'CONSUMER') {
    return (
      <div className="consumer-stack mx-auto w-full max-w-xl">
        <PageHeader
          title="Canal de denúncias"
          description="O registro de denúncias é exclusivo para contas de cidadão ou acesso anônimo."
        />
        <SurfaceCard padding="lg" className="items-start">
          <Button
            type="button"
            variant="outline"
            onClick={() => void navigate({ to: '/atendimentos' })}
          >
            Voltar para atendimentos
          </Button>
        </SurfaceCard>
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
