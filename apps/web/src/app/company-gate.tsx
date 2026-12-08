import type { AnyRouter } from '@tanstack/react-router';
import { RouterProvider } from '@tanstack/react-router';

import { CompanyEntry } from '@/app/company-entry';
import { PublicMark, Wordmark } from '@/components/public/public-ui';
import { SurfaceCard } from '@/components/surface-card';
import { Skeleton } from '@/components/ui/skeleton';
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
      <div className="flex min-h-svh items-center justify-center bg-background p-6">
        <SurfaceCard padding="lg" className="w-full max-w-sm items-center text-center">
          <span className="inline-flex items-center gap-2">
            <PublicMark />
            <Wordmark className="text-base" />
          </span>
          <Skeleton aria-hidden="true" className="h-2 w-40" />
          <p role="status" className="text-sm text-muted-foreground">
            Carregando…
          </p>
        </SurfaceCard>
      </div>
    );
  }
  return <RouterProvider router={router} />;
}
