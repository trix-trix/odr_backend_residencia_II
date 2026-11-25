import { govbrLoginUrl, selectedCompany } from '@/lib/company';
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';

import { PageHeading } from '@/components/page-heading';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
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
      <PageHeading title="Entrar" description="Acesse para registrar e acompanhar reclamações." />
      <Card>
        <CardContent className="flex flex-col gap-4">
          <h2 className="font-heading text-base font-medium">Acesso do consumidor</h2>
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

          <Separator />

          <nav
            aria-label="Outras formas de acesso"
            className="flex flex-col gap-2 text-sm text-muted-foreground"
          >
            <p>
              Não tem conta?{' '}
              <Link
                to="/cadastro"
                className="font-medium text-foreground underline-offset-4 hover:underline"
              >
                Criar conta
              </Link>
            </p>
            <p>
              Prefere não se identificar?{' '}
              <Link
                to="/anonimo"
                className="font-medium text-foreground underline-offset-4 hover:underline"
              >
                Continuar sem login
              </Link>
            </p>
            <p>
              Registrou sem login?{' '}
              <Link
                to="/chave"
                className="font-medium text-foreground underline-offset-4 hover:underline"
              >
                Já tenho um código
              </Link>
            </p>
          </nav>
        </CardContent>
      </Card>

      {staffSignIn === 'SIMULATED' && (
        <Card size="sm" className="bg-muted/40">
          <CardContent>
            <SimulatedStaffLoginForm onSuccess={() => void navigate({ to: '/' })} />
          </CardContent>
        </Card>
      )}

      {staffSignIn === 'GOVBR' && company && (
        <Card size="sm" className="bg-muted/40">
          <CardContent className="flex flex-col gap-3">
            <h2 className="font-heading text-base font-medium">Acesso do funcionário</h2>
            <a
              href={govbrLoginUrl(company)}
              className={buttonVariants({ variant: 'outline', className: 'w-full' })}
            >
              Entrar com Gov.br
            </a>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
