import { useNavigate } from '@tanstack/react-router';
import { BriefcaseBusinessIcon } from 'lucide-react';

import { PublicAuth } from '@/components/public/public-ui';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { buttonVariants } from '@/components/ui/button';
import { SimulatedStaffLoginForm } from '@/features/auth/components/simulated-staff-login-form';
import { useSession } from '@/features/auth/queries';
import { govbrLoginUrl } from '@/lib/company';

export function StaffLoginPage() {
  const { data: session } = useSession();
  const navigate = useNavigate();

  return (
    <PublicAuth
      theme="staff"
      title="Acesso de funcionários"
      description="Entre para acessar a área interna de atendimento da sua empresa."
      panelTitle="Transforme diálogo em soluções."
      panelDescription="Gerencie atendimentos, acompanhe casos e ajude a construir soluções para os consumidores."
      icon={BriefcaseBusinessIcon}
    >
      {session?.staffSignIn === 'SIMULATED' && (
        <SimulatedStaffLoginForm onSuccess={() => void navigate({ to: '/' })} />
      )}
      {session?.staffSignIn === 'GOVBR' && (
        <a
          href={govbrLoginUrl(session.company.slug)}
          className={buttonVariants({ className: 'public-button' })}
        >
          Entrar com Gov.br
        </a>
      )}
      {session?.staffSignIn === 'NONE' && (
        <Alert>
          <AlertDescription>
            O acesso de funcionários está indisponível nesta empresa.
          </AlertDescription>
        </Alert>
      )}
    </PublicAuth>
  );
}
