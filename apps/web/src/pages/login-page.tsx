import { govbrLoginUrl, selectedCompany } from '@/lib/company';
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';

import { PageHeading } from '@/components/page-heading';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Card, CardContent } from '@/components/ui/card';
import { LoginForm } from '@/features/auth/components/login-form';
import { SimulatedStaffLoginForm } from '@/features/auth/components/simulated-staff-login-form';
import { useSession } from '@/features/auth/queries';

const loginRoute = getRouteApi('/entrar');

export function LoginPage() {
  const search = loginRoute.useSearch();
  const navigate = useNavigate();
  const company = selectedCompany();
  const { data: session } = useSession();
  const staffSignIn = session?.staffSignIn;

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6">
      <PageHeading title="Entrar" />
      <Card>
        <CardContent className="flex flex-col gap-4">
          {search.registered && (
            <Alert>
              <AlertDescription>Conta criada. Entre para continuar.</AlertDescription>
            </Alert>
          )}
          {search.expired && (
            <Alert>
              <AlertDescription>
                Sua sessão expirou. Entre novamente para continuar de onde parou.
              </AlertDescription>
            </Alert>
          )}

          <LoginForm onSuccess={() => void navigate({ to: '/' })} />

          {staffSignIn === 'SIMULATED' && (
            <SimulatedStaffLoginForm onSuccess={() => void navigate({ to: '/' })} />
          )}

          {staffSignIn === 'GOVBR' && company && (
            <a href={govbrLoginUrl(company)} className="underline underline-offset-4">
              Entrar com Gov.br (funcionários)
            </a>
          )}

          <nav aria-label="Outras formas de acesso" className="flex flex-col gap-2 text-sm">
            <Link to="/cadastro" className="underline underline-offset-4">
              Criar conta
            </Link>
            <Link to="/anonimo" className="underline underline-offset-4">
              Continuar sem login
            </Link>
            <Link to="/chave" className="underline underline-offset-4">
              Já tenho uma chave
            </Link>
          </nav>
        </CardContent>
      </Card>
    </div>
  );
}
