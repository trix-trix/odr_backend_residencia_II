import { useNavigate, Link } from '@tanstack/react-router';
import type { AnonymousRegistrationResponse } from '@residencia/contracts';
import { useState } from 'react';

import { AccessKeyNotice } from '@/features/auth/components/access-key-notice';
import { AnonymousStart } from '@/features/auth/components/anonymous-start';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';

export function AnonymousPage() {
  const navigate = useNavigate();
  // The key lives only in this state: it is not stored, logged or put in the URL.
  const [result, setResult] = useState<AnonymousRegistrationResponse | null>(null);

  return (
    <div className="mx-auto flex min-h-svh max-w-md flex-col justify-center gap-4 p-4">
      <Card>
        <CardHeader>
          <h1 className="text-xl font-semibold">Continuar sem login</h1>
        </CardHeader>
        <CardContent>
          {result === null ? (
            <div className="flex flex-col gap-4">
              <AnonymousStart onStarted={setResult} />
              <Link to="/chave" className={buttonVariants({ variant: 'link' })}>
                Já tenho uma chave
              </Link>
            </div>
          ) : (
            <AccessKeyNotice
              accessKey={result.accessKey}
              onConfirm={() => void navigate({ to: '/' })}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
