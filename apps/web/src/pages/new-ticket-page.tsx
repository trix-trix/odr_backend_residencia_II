import { useNavigate } from '@tanstack/react-router';

import { useSession } from '@/features/auth/queries';
import { RegistrationWizard } from '@/features/tickets/registration/registration-wizard';

export function NewTicketPage() {
  const { data: session } = useSession();
  const navigate = useNavigate();
  const anonymous = session?.account?.anonymous ?? false;

  return (
    <RegistrationWizard
      anonymous={anonymous}
      onCancel={() => void navigate({ to: '/reclamacoes' })}
      onViewTicket={(ticketId) =>
        void navigate({ to: '/reclamacoes/$ticketId', params: { ticketId } })
      }
    />
  );
}
