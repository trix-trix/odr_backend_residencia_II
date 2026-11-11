import { Link } from '@tanstack/react-router';

import { PageHeading } from '@/components/page-heading';
import { SkeletonGroup } from '@/components/loading';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { adminSections } from '@/features/admin/sections';
import { useSession } from '@/features/auth/queries';
import { hasPermission } from '@/lib/permissions';

export function AdminPage() {
  const { data: session } = useSession();
  const account = session?.account ?? null;

  if (!account) return <AdminSkeleton />;

  const visibleSections = adminSections.filter((section) =>
    hasPermission(account, section.permission),
  );

  return (
    <div className="flex flex-col gap-8">
      <PageHeading title="Administração" />

      <div className="grid gap-4 sm:grid-cols-2">
        {visibleSections.map((section) => (
          <Card key={section.to}>
            <CardHeader>
              <h2 className="font-heading text-base font-medium">{section.title}</h2>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <p className="text-sm text-muted-foreground">{section.description}</p>
              <div>
                <Link
                  to={section.to}
                  aria-label={`Abrir ${section.title}`}
                  className={buttonVariants({ variant: 'outline' })}
                >
                  Abrir
                </Link>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

function AdminSkeleton() {
  return (
    <SkeletonGroup className="flex flex-col gap-4">
      <Skeleton className="h-8 w-1/2" />
      <Skeleton className="h-32 w-full" />
      <Skeleton className="h-32 w-full" />
    </SkeletonGroup>
  );
}
