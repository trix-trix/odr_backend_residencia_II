import { Link } from '@tanstack/react-router';

import { PageHeader } from '@/components/page-header';
import { SurfaceCard } from '@/components/surface-card';
import { buttonVariants } from '@/components/ui/button';
import { useDocumentTitle } from '@/lib/document-title';

export function NotFound() {
  useDocumentTitle('Página não encontrada');

  return (
    <div className="mx-auto my-auto w-full max-w-md py-6">
      <SurfaceCard padding="lg" className="gap-6">
        <PageHeader
          eyebrow="Erro 404"
          title="Página não encontrada"
          description="O endereço que você abriu não existe ou foi movido."
        />
        <div>
          <Link to="/" className={buttonVariants({ variant: 'outline' })}>
            Voltar ao início
          </Link>
        </div>
      </SurfaceCard>
    </div>
  );
}
