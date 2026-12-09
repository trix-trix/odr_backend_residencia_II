import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { AuthSessionResponse } from '@residencia/contracts';

import {
  changePassword,
  confirmPasswordReset,
  fetchSession,
  login,
  loginWithKey,
  logout,
  register,
  registerAnonymous,
  requestPasswordReset,
  staffLogin,
  upgradeAnonymousAccount,
} from './api';

export const authKeys = {
  session: ['auth', 'session'] as const,
};

export const sessionQueryOptions = queryOptions({
  queryKey: authKeys.session,
  queryFn: fetchSession,
  staleTime: 60_000,
});

export function useSession() {
  return useQuery(sessionQueryOptions);
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: login,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.session }),
  });
}

export function useRequestPasswordReset() {
  return useMutation({ mutationFn: requestPasswordReset });
}

export function useConfirmPasswordReset() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: confirmPasswordReset,
    // Any session this browser held for the account has just ended.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.session }),
  });
}

export function useRegister() {
  return useMutation({ mutationFn: register });
}

export function useAnonymousRegistration() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: registerAnonymous,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.session }),
  });
}

export function useKeyLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: loginWithKey,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.session }),
  });
}

export function useUpgradeAnonymousAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: upgradeAnonymousAccount,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.session }),
  });
}

export function useChangePassword() {
  return useMutation({ mutationFn: changePassword });
}

export function useStaffLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: staffLogin,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.session }),
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: logout,
    onSuccess: async () => {
      // Cancel in-flight fetches so a late response from the old session cannot repopulate cache.
      await queryClient.cancelQueries();
      const previous = queryClient.getQueryData<AuthSessionResponse>(authKeys.session);
      // Remove all account-scoped queries while keeping the observed `authKeys.session` query
      // attached so mounted `useSession()` hooks (RootLayout, HomePage, etc.) re-render immediately.
      queryClient.removeQueries({
        predicate: (query) =>
          query.queryKey[0] !== authKeys.session[0] && query.queryKey[0] !== 'branding',
      });
      if (previous) {
        queryClient.setQueryData<AuthSessionResponse>(authKeys.session, {
          ...previous,
          authenticated: false,
          account: null,
        });
      } else {
        await queryClient.invalidateQueries({ queryKey: authKeys.session });
      }
    },
  });
}
