import type { AnyRouter } from '@tanstack/react-router';
import { RouterProvider } from '@tanstack/react-router';

import { CompanyEntry } from '@/app/company-entry';
import { useSession } from '@/features/auth/queries';
import { ApiRequestError } from '@/lib/api/client';

/**
 * The session query runs first on every load and carries `X-Company`, so its 404 is the
 * API saying the company in the address does not exist (or is disabled).
 */
export function CompanyGate({ router, slug }: { router: AnyRouter; slug: string }) {
  const session = useSession();

  if (session.error instanceof ApiRequestError && session.error.status === 404) {
    return <CompanyEntry unknownSlug={slug} />;
  }
  if (session.isPending) {
    return (
      <p role="status" className="p-4 text-sm text-muted-foreground">
        Carregando…
      </p>
    );
  }
  return <RouterProvider router={router} />;
}
