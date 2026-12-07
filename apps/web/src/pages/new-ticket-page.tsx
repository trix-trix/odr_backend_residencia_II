import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';

import { SkeletonGroup } from '@/components/loading';
import { PageHeading } from '@/components/page-heading';
import { QueryError } from '@/components/query-error';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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
      <SkeletonGroup label="Verificando seu acesso…" className="flex flex-col gap-4">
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
      <div className="mx-auto flex w-full max-w-lg flex-col gap-6">
        <PageHeading
          title="Reclamação já registrada"
          description="O acesso anônimo permite registrar apenas uma reclamação por código."
        />
        <Card>
          <CardContent className="flex flex-col gap-4 pt-6">
            <div className="flex flex-col gap-1">
              <span className="text-sm text-muted-foreground">Código da sua reclamação</span>
              <p className="font-mono text-lg font-semibold text-(--brand-accent-ink)">
                {existing.trackingCode}
              </p>
              <p className="text-sm text-muted-foreground">{existing.problem}</p>
            </div>
            <Button type="button" onClick={() => onViewTicket(existing.id)}>
              Ver minha reclamação
            </Button>
          </CardContent>
        </Card>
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
