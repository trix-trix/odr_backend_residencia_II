import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';
import { MessagesSquareIcon } from 'lucide-react';

import { PublicAuth } from '@/components/public/public-ui';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { LoginForm } from '@/features/auth/components/login-form';

const loginRoute = getRouteApi('/entrar');

export function LoginPage() {
  const search = loginRoute.useSearch();
  const navigate = useNavigate();

  return (
    <PublicAuth
      theme="login"
      title="Bem-vindo de volta"
      description="Entre com seu e-mail e senha para acessar sua conta."
      panelTitle="Seu atendimento começa aqui."
      panelDescription="Acompanhe suas reclamações e continue suas conversas com a empresa."
      icon={MessagesSquareIcon}
    >
      {search.registered && (
        <Alert>
          <AlertDescription>Conta criada. Entre para continuar.</AlertDescription>
        </Alert>
      )}
      {search.passwordReset && (
        <Alert>
          <AlertDescription>Senha alterada. Entre com a nova senha.</AlertDescription>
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
      <Link to="/esqueci-senha" className="public-link self-start text-sm">
        Esqueci minha senha
      </Link>
      <p className="border-t pt-2 text-sm text-muted-foreground">
        Não tem conta?{' '}
        <Link to="/cadastro" className="public-link">
          Criar conta
        </Link>
      </p>
    </PublicAuth>
  );
}
