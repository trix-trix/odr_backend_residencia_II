import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import type { AuthSessionResponse } from '@residencia/contracts';

import { setSessionExpiredHandler } from '@/lib/api/client';
import { createQueryClient } from '@/lib/query-client';
import { authKeys } from '@/features/auth/queries';
import { createAppRouter } from '@/router';

import { CompanyEntry } from '@/app/company-entry';
import { CompanyGate } from '@/app/company-gate';
import { AppToaster } from '@/components/app-toaster';
import { ThemeProvider } from '@/components/theme/theme-provider';
import { TooltipProvider } from '@/components/ui/tooltip';
import { companyBasepath, selectedCompany } from '@/lib/company';

import './index.css';

const queryClient = createQueryClient();
const company = selectedCompany();
const router = createAppRouter(
  queryClient,
  undefined,
  company ? companyBasepath(company) : undefined,
);

// A 401 on a protected call means the session ended: forget the account and sign in again.
setSessionExpiredHandler(() => {
  queryClient.setQueryData(authKeys.session, (previous: AuthSessionResponse | undefined) =>
    previous ? { ...previous, authenticated: false, account: null } : undefined,
  );
  void router.navigate({ to: '/entrar', search: { expired: true } });
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <TooltipProvider delay={300}>
        <AppToaster>
          <QueryClientProvider client={queryClient}>
            {company ? (
              <CompanyGate router={router} slug={company} />
            ) : (
              <CompanyEntry signup={/^\/cadastro-empresa\/?$/.test(window.location.pathname)} />
            )}
          </QueryClientProvider>
        </AppToaster>
      </TooltipProvider>
    </ThemeProvider>
  </StrictMode>,
);
