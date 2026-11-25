import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { UpdateCompanyBrandingRequest } from '@residencia/contracts';

import { getAdminBranding, getPublicBranding, updateAdminBranding } from './api';

export const brandingKeys = {
  all: ['branding'] as const,
  public: ['branding', 'public'] as const,
  admin: ['branding', 'admin'] as const,
};

export function usePublicBranding() {
  return useQuery({
    queryKey: brandingKeys.public,
    queryFn: getPublicBranding,
    staleTime: 5 * 60 * 1000,
  });
}

export function useAdminBranding() {
  return useQuery({
    queryKey: brandingKeys.admin,
    queryFn: getAdminBranding,
  });
}

export function useUpdateAdminBranding() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateCompanyBrandingRequest) => updateAdminBranding(body),
    onSuccess: (updated) => {
      queryClient.setQueryData(brandingKeys.admin, updated);
      return queryClient.invalidateQueries({ queryKey: brandingKeys.public });
    },
  });
}
