import { Link, useNavigate } from '@tanstack/react-router';
import { ShieldCheckIcon } from 'lucide-react';

import { PublicAuth } from '@/components/public/public-ui';
import { AnonymousStart } from '@/features/auth/components/anonymous-start';

export function AnonymousPage() {
  const navigate = useNavigate();

  return (
    <PublicAuth
      theme="anonymous"
      title="Continuar sem login"
      panelTitle="Você pode registrar sem se identificar."
      panelDescription="Guarde o código gerado ao final. Você precisará dele para voltar ao atendimento."
      icon={ShieldCheckIcon}
    >
      <AnonymousStart onStarted={() => void navigate({ to: '/reclamacoes/nova' })} />
      <Link to="/chave" className="public-link self-start">
        Já tenho um código
      </Link>
    </PublicAuth>
  );
}
