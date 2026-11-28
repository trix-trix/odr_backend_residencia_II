import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { AuthSessionResponse } from '@residencia/contracts';

import {
  fetchSession,
  login,
  loginWithKey,
  logout,
  register,
  registerAnonymous,
  simulatedStaffLogin,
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

export function useSimulatedStaffLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: simulatedStaffLogin,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.session }),
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: logout,
    onSuccess: () => {
      // Drop every cached account-scoped query, then mark the visitor as signed out.
      const previous = queryClient.getQueryData<AuthSessionResponse>(authKeys.session);
      queryClient.clear();
      if (previous) {
        queryClient.setQueryData(authKeys.session, {
          ...previous,
          authenticated: false,
          account: null,
        } satisfies AuthSessionResponse);
      }
    },
  });
}
