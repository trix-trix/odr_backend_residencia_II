import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';

import { SkeletonGroup } from '@/components/loading';
import { PageHeader } from '@/components/page-header';
import { QueryError } from '@/components/query-error';
import { SurfaceCard } from '@/components/surface-card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useSession } from '@/features/auth/queries';
import { listTickets } from '@/features/tickets/api';
import { RegistrationWizard } from '@/features/tickets/registration/registration-wizard';
import { messageForError } from '@/lib/error-messages';

function AnonymousNewTicket({
  accountId,
  onCancel,
  onViewTicket,
}: {
  accountId: string;
  onCancel: () => void;
  onViewTicket: (ticketId: string) => void;
}) {
  // Uses a separate non-`tickets` key and `gcTime: 0` so submitting the single ticket
  // never invalidates this initial gate and unmounts RegistrationSuccess mid-flow,
  // while future visits to /reclamacoes/nova re-check cleanly.
  const initialCheck = useQuery({
    queryKey: ['anonymous-ticket-check', accountId] as const,
    queryFn: () => listTickets({ page: 1, pageSize: 1 }),
    staleTime: Infinity,
    gcTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  if (initialCheck.isPending) {
    return (
      <SkeletonGroup label="Verificando seu acesso…" className="consumer-stack consumer-wizard">
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-32 w-full" />
      </SkeletonGroup>
    );
  }

  if (initialCheck.error) {
    return (
      <QueryError
        message={messageForError(
          initialCheck.error,
          'Não foi possível verificar seu acesso anônimo. Tente de novo.',
        )}
        onRetry={() => void initialCheck.refetch()}
      />
    );
  }

  const existing = initialCheck.data?.data[0];
  if (existing) {
    return (
      <div className="consumer-stack consumer-wizard max-w-xl">
        <PageHeader
          title="Reclamação já registrada"
          description="O acesso anônimo permite registrar apenas uma reclamação por código."
        />
        <SurfaceCard padding="lg" className="gap-4">
          <div className="flex flex-col gap-1.5">
            <span className="text-sm text-muted-foreground">Código da sua reclamação</span>
            <p className="font-mono text-lg font-semibold tracking-wider text-(--brand-accent-ink) tabular-nums">
              {existing.trackingCode}
            </p>
            <p className="text-sm text-muted-foreground wrap-anywhere">{existing.problem}</p>
          </div>
          <Button type="button" className="w-fit" onClick={() => onViewTicket(existing.id)}>
            Ver minha reclamação
          </Button>
        </SurfaceCard>
      </div>
    );
  }

  return <RegistrationWizard anonymous onCancel={onCancel} onViewTicket={onViewTicket} />;
}

export function NewTicketPage() {
  const { data: session } = useSession();
  const navigate = useNavigate();
  const account = session?.account;
  const onCancel = () => void navigate({ to: '/reclamacoes' });
  const onViewTicket = (ticketId: string) =>
    void navigate({ to: '/reclamacoes/$ticketId', params: { ticketId } });

  if (account?.anonymous) {
    return (
      <AnonymousNewTicket accountId={account.id} onCancel={onCancel} onViewTicket={onViewTicket} />
    );
  }

  return <RegistrationWizard anonymous={false} onCancel={onCancel} onViewTicket={onViewTicket} />;
}
