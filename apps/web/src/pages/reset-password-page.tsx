import { useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { KeyRoundIcon } from 'lucide-react';

import { PublicAuth } from '@/components/public/public-ui';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { ResetPasswordForm } from '@/features/auth/components/reset-password-form';
import { takeResetTokenFromLocation } from '@/features/auth/reset-token';

const INVALID_LINK =
  'Este link não vale mais: ele expirou, já foi usado ou foi trocado por um mais novo. Peça outro.';

export function ResetPasswordPage() {
  const navigate = useNavigate();
  // Read once: the fragment is cleared from the address bar as soon as it is taken.
  const [token] = useState(() => takeResetTokenFromLocation());
  const [invalid, setInvalid] = useState(token === null);

  return (
    <PublicAuth
      theme="login"
      title="Criar nova senha"
      description="Escolha a nova senha da sua conta."
      panelTitle="Recupere o acesso à sua conta."
      panelDescription="Depois de trocar a senha, entre de novo com ela."
      icon={KeyRoundIcon}
    >
      {invalid || token === null ? (
        <Alert variant="destructive">
          <AlertDescription>{INVALID_LINK}</AlertDescription>
        </Alert>
      ) : (
        <ResetPasswordForm
          token={token}
          onDone={() => void navigate({ to: '/entrar', search: { passwordReset: true } })}
          onInvalidLink={() => setInvalid(true)}
        />
      )}
      <p className="border-t pt-2 text-sm text-muted-foreground">
        <Link to="/esqueci-senha" className="public-link">
          Pedir um novo link
        </Link>
      </p>
    </PublicAuth>
  );
}
