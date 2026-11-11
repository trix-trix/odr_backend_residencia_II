import type { AnonymousRegistrationResponse } from '@residencia/contracts';

import { LoadingSpinner } from '@/components/loading';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useAnonymousRegistration } from '@/features/auth/queries';
import { toFormFailure } from '@/lib/form-errors';

/** Starts an anonymous consumer: no account data, only an access key for later. */
export function AnonymousStart({
  onStarted,
}: {
  onStarted: (result: AnonymousRegistrationResponse) => void;
}) {
  const registration = useAnonymousRegistration();

  async function handleClick() {
    let result: AnonymousRegistrationResponse;
    try {
      result = await registration.mutateAsync();
    } catch {
      return;
    }
    onStarted(result);
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Você pode registrar um caso sem fazer login e sem informar dados pessoais. Ao continuar,
        você receberá uma chave de acesso para acompanhar o caso depois.
      </p>

      {registration.isError ? (
        <Alert variant="destructive">
          <AlertDescription>
            {
              toFormFailure(
                registration.error,
                'Não foi possível criar seu acesso anônimo. Tente de novo.',
              ).message
            }
          </AlertDescription>
        </Alert>
      ) : null}

      <Button type="button" onClick={handleClick} disabled={registration.isPending}>
        {registration.isPending ? (
          <>
            <LoadingSpinner aria-hidden="true" />
            Criando acesso…
          </>
        ) : (
          'Continuar sem login'
        )}
      </Button>
    </div>
  );
}
