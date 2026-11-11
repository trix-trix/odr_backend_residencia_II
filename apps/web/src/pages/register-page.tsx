import { Link, useNavigate } from '@tanstack/react-router';

import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { RegisterForm } from '@/features/auth/components/register-form';

export function RegisterPage() {
  const navigate = useNavigate();

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-md flex-col justify-center gap-4 p-4">
      <Card>
        <CardHeader>
          <h1 className="font-heading text-lg font-medium">Criar conta</h1>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <RegisterForm
            onRegistered={() => void navigate({ to: '/entrar', search: { registered: true } })}
          />
          <p className="text-sm">
            <Link to="/entrar" className="underline underline-offset-4">
              Já tenho conta
            </Link>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
