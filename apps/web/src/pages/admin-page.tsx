import { NavCard } from '@/components/nav-card';
import { PageHeading } from '@/components/page-heading';
import { SkeletonGroup } from '@/components/loading';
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
      <PageHeading
        title="Administração"
        description="Configure como a empresa recebe e distribui os chamados."
      />

      <div className="grid gap-3 sm:grid-cols-2">
        {visibleSections.map((section) => (
          <NavCard
            key={section.to}
            to={section.to}
            icon={section.icon}
            title={section.title}
            description={section.description}
          />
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
