import {
  AdminCompanyBrandingResponse,
  PublicCompanyBrandingResponse,
  type UpdateCompanyBrandingRequest,
} from '@residencia/contracts';

import { apiRequest } from '@/lib/api/client';

export function getPublicBranding(): Promise<PublicCompanyBrandingResponse> {
  return apiRequest({
    path: '/api/company/branding',
    schema: PublicCompanyBrandingResponse,
  });
}

export function getAdminBranding(): Promise<AdminCompanyBrandingResponse> {
  return apiRequest({
    path: '/api/admin/branding',
    schema: AdminCompanyBrandingResponse,
  });
}

export function updateAdminBranding(
  body: UpdateCompanyBrandingRequest,
): Promise<AdminCompanyBrandingResponse> {
  return apiRequest({
    path: '/api/admin/branding',
    method: 'PATCH',
    body,
    schema: AdminCompanyBrandingResponse,
  });
}
