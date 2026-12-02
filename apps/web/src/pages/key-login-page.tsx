import { useNavigate } from '@tanstack/react-router';

import { KeyRoundIcon } from 'lucide-react';

import { PublicAuth } from '@/components/public/public-ui';
import { KeyLoginForm } from '@/features/auth/components/key-login-form';

export function KeyLoginPage() {
  const navigate = useNavigate();

  return (
    <PublicAuth
      theme="code"
      title="Informar código de acesso"
      panelTitle="Retome seu atendimento."
      panelDescription="Use o código da reclamação para consultar as atualizações e responder à empresa."
      icon={KeyRoundIcon}
    >
      <KeyLoginForm
        onSuccess={(_account, ticketId, notFoundCode, lookupFailedCode) => {
          if (ticketId) {
            void navigate({ to: '/reclamacoes/$ticketId', params: { ticketId } });
          } else if (notFoundCode) {
            void navigate({
              to: '/reclamacoes',
              search: { codigoNaoEncontrado: notFoundCode },
            });
          } else if (lookupFailedCode) {
            void navigate({
              to: '/reclamacoes',
              search: { erroConsultaCodigo: lookupFailedCode },
            });
          } else {
            void navigate({ to: '/' });
          }
        }}
      />
    </PublicAuth>
  );
}
