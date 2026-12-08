import { Link, type ErrorComponentProps } from '@tanstack/react-router';

import { SurfaceCard } from '@/components/surface-card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { messageForError } from '@/lib/error-messages';

// The message comes from messageForError, never from error.message or the stack.
export function RouteError({ error, reset }: ErrorComponentProps) {
  return (
    <div className="mx-auto my-auto w-full max-w-md py-6">
      <SurfaceCard padding="lg" className="gap-4">
        <Alert variant="destructive">
          <AlertTitle>Não foi possível mostrar esta página</AlertTitle>
          <AlertDescription>
            {messageForError(
              error,
              'Algo deu errado ao abrir esta página. Tente de novo ou volte ao início.',
            )}
          </AlertDescription>
        </Alert>
        <div className="flex flex-wrap gap-2">
          <Button onClick={reset}>Tentar de novo</Button>
          <Link to="/" className={buttonVariants({ variant: 'outline' })}>
            Voltar ao início
          </Link>
        </div>
      </SurfaceCard>
    </div>
  );
}
