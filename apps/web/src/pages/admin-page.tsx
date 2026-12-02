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
    <div className="consumer-stack staff-admin">
      <PageHeading
        title="Administração"
        className="consumer-page-title"
        description="Configure como a empresa recebe e distribui os chamados."
      />

      {[
        {
          name: 'Operação e acesso',
          items: visibleSections.filter(({ to }) => to !== '/administracao/identidade'),
        },
        {
          name: 'Personalização',
          items: visibleSections.filter(({ to }) => to === '/administracao/identidade'),
        },
      ]
        .filter(({ items }) => items.length)
        .map(({ name, items }) => (
          <section key={name} className="consumer-stack" aria-label={name}>
            <h2 className="text-lg font-semibold">{name}</h2>
            <div className="staff-admin-grid">
              {items.map((section) => (
                <NavCard
                  key={section.to}
                  to={section.to}
                  icon={section.icon}
                  title={section.title}
                  description={section.description}
                />
              ))}
            </div>
          </section>
        ))}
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
