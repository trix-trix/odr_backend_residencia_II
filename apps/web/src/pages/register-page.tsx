import { Link, useNavigate } from '@tanstack/react-router';

import { PageHeading } from '@/components/page-heading';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { RegisterForm } from '@/features/auth/components/register-form';

export function RegisterPage() {
  const navigate = useNavigate();

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6">
      <PageHeading
        title="Criar conta"
        description="Com uma conta, você acompanha todas as suas reclamações em um só lugar."
      />
      <Card>
        <CardContent className="flex flex-col gap-4">
          <RegisterForm
            onRegistered={() => void navigate({ to: '/entrar', search: { registered: true } })}
          />
          <Separator />
          <p className="text-sm text-muted-foreground">
            Já tem uma conta?{' '}
            <Link
              to="/entrar"
              className="font-medium text-foreground underline-offset-4 hover:underline"
            >
              Entrar
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
