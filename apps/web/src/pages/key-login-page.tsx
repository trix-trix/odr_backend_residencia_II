import { Link, useNavigate } from '@tanstack/react-router';

import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { KeyLoginForm } from '@/features/auth/components/key-login-form';

export function KeyLoginPage() {
  const navigate = useNavigate();

  return (
    <div className="mx-auto flex min-h-svh max-w-md flex-col justify-center gap-4 p-4">
      <Card>
        <CardHeader>
          <h1 className="text-xl font-semibold">Informar chave de acesso</h1>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <KeyLoginForm onSuccess={() => void navigate({ to: '/' })} />
          <div className="flex flex-col items-start gap-1">
            <Link to="/anonimo" className={buttonVariants({ variant: 'link' })}>
              Continuar sem login
            </Link>
            <Link to="/entrar" className={buttonVariants({ variant: 'link' })}>
              Entrar com e-mail
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
