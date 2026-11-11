import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { LoginForm } from '@/features/auth/components/login-form';

const loginRoute = getRouteApi('/entrar');

export function LoginPage() {
  const search = loginRoute.useSearch();
  const navigate = useNavigate();

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-md flex-col justify-center gap-4 p-4">
      <Card>
        <CardHeader>
          <h1 className="font-heading text-lg font-medium">Entrar</h1>
        </CardHeader>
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
    </main>
  );
}
