import { Link } from '@tanstack/react-router';
import { KeyRoundIcon } from 'lucide-react';

import { PublicAuth } from '@/components/public/public-ui';
import { ForgotPasswordForm } from '@/features/auth/components/forgot-password-form';

export function ForgotPasswordPage() {
  return (
    <PublicAuth
      theme="login"
      title="Esqueci minha senha"
      description="Informe o e-mail da sua conta e enviaremos um link para criar uma nova senha."
      panelTitle="Recupere o acesso à sua conta."
      panelDescription="O link chega por e-mail e vale por 30 minutos."
      icon={KeyRoundIcon}
    >
      <ForgotPasswordForm />
      <p className="border-t pt-2 text-sm text-muted-foreground">
        Lembrou a senha?{' '}
        <Link to="/entrar" className="public-link">
          Entrar
        </Link>
      </p>
    </PublicAuth>
  );
}
