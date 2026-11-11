import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { setSessionExpiredHandler } from '@/lib/api/client';
import { createQueryClient } from '@/lib/query-client';
import { authKeys } from '@/features/auth/queries';
import { createAppRouter } from '@/router';

import './index.css';

const queryClient = createQueryClient();
const router = createAppRouter(queryClient);

// A 401 on a protected call means the session ended: forget the account and sign in again.
setSessionExpiredHandler(() => {
  queryClient.setQueryData(authKeys.session, { authenticated: false, account: null });
  void router.navigate({ to: '/entrar', search: { expired: true } });
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
