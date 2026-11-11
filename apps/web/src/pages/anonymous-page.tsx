import { useNavigate, Link } from '@tanstack/react-router';
import type { AnonymousRegistrationResponse } from '@residencia/contracts';
import { useState } from 'react';

import { AccessKeyNotice } from '@/features/auth/components/access-key-notice';
import { AnonymousStart } from '@/features/auth/components/anonymous-start';
import { PageHeading } from '@/components/page-heading';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export function AnonymousPage() {
  const navigate = useNavigate();
  // The key lives only in this state: it is not stored, logged or put in the URL.
  const [result, setResult] = useState<AnonymousRegistrationResponse | null>(null);

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6">
      <PageHeading title="Continuar sem login" />
      <Card>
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
