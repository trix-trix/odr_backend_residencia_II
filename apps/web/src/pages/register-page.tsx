import { Link, useNavigate } from '@tanstack/react-router';

import { PageHeading } from '@/components/page-heading';
import { Card, CardContent } from '@/components/ui/card';
import { RegisterForm } from '@/features/auth/components/register-form';

export function RegisterPage() {
  const navigate = useNavigate();

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6">
      <PageHeading title="Criar conta" />
      <Card>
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
    </div>
  );
}
