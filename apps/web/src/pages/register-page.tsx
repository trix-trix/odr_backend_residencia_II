import { Link, useNavigate } from '@tanstack/react-router';
import { UserPlusIcon } from 'lucide-react';

import { PublicAuth } from '@/components/public/public-ui';
import { RegisterForm } from '@/features/auth/components/register-form';

export function RegisterPage() {
  const navigate = useNavigate();

  return (
    <PublicAuth
      theme="register"
      title="Criar conta"
      description="Preencha seus dados para começar."
      panelTitle="Seus atendimentos, em um só lugar."
      panelDescription="Com uma conta, você pode voltar para consultar o histórico das suas reclamações."
      icon={UserPlusIcon}
    >
      <RegisterForm
        onRegistered={() => void navigate({ to: '/entrar', search: { registered: true } })}
      />
      <p className="border-t pt-2 text-sm text-muted-foreground">
        Já tem uma conta?{' '}
        <Link to="/entrar" className="public-link">
          Entrar
        </Link>
      </p>
    </PublicAuth>
  );
}
