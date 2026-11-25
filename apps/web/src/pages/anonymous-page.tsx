import { useNavigate, Link } from '@tanstack/react-router';

import { AnonymousStart } from '@/features/auth/components/anonymous-start';
import { PageHeading } from '@/components/page-heading';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export function AnonymousPage() {
  const navigate = useNavigate();

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6">
      <PageHeading title="Continuar sem login" />
      <Card>
        <CardContent>
          <div className="flex flex-col gap-4">
            <AnonymousStart onStarted={() => void navigate({ to: '/reclamacoes/nova' })} />
            <Link to="/chave" className={buttonVariants({ variant: 'link' })}>
              Já tenho um código
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
