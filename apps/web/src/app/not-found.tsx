import { Link } from '@tanstack/react-router';

import { PageHeading } from '@/components/page-heading';
import { buttonVariants } from '@/components/ui/button';
import { useDocumentTitle } from '@/lib/document-title';

export function NotFound() {
  useDocumentTitle('Página não encontrada');

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6">
      <PageHeading
        title="Página não encontrada"
        description="O endereço que você abriu não existe ou foi movido."
      />
      <div>
        <Link to="/" className={buttonVariants({ variant: 'outline' })}>
          Voltar ao início
        </Link>
      </div>
    </div>
  );
}
