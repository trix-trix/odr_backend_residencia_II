import type { AccountResponse } from '@residencia/contracts';

import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
import { Skeleton } from '@/components/ui/skeleton';
import { StaffDashboard } from '@/features/staff/staff-dashboard';
import { ConsumerHome } from '@/features/consumer/consumer-home';
import { useSession } from '@/features/auth/queries';
import { messageForError } from '@/lib/error-messages';

import { VisitorHome } from './visitor-home';

export function HomePage() {
  const { data: session, error, refetch } = useSession();

  if (!session && error) {
    return (
      <QueryError
        message={messageForError(error, 'Não foi possível carregar a página. Tente de novo.')}
        onRetry={() => void refetch()}
      />
    );
  }
  if (!session) return <HomeSkeleton />;
  if (session.authenticated && session.account) return <SignedInHome account={session.account} />;
  return <VisitorHome />;
}

function HomeSkeleton() {
  return (
    <SkeletonGroup className="flex flex-col gap-4">
      <Skeleton className="h-8 w-3/4" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-32 w-full" />
    </SkeletonGroup>
  );
}

function SignedInHome({ account }: { account: AccountResponse }) {
  return account.kind === 'CONSUMER' ? (
    <ConsumerHome account={account} />
  ) : (
    <StaffDashboard account={account} />
  );
}
