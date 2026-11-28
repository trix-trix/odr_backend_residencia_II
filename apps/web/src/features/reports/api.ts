import {
  ApiError,
  COMPANY_HEADER_NAME,
  DashboardResponse,
  type DashboardQuery,
  type TicketsReportQuery,
} from '@residencia/contracts';

import { ApiRequestError, apiRequest } from '@/lib/api/client';
import { selectedCompany } from '@/lib/company';

export function getDashboardReport(query: DashboardQuery = {}): Promise<DashboardResponse> {
  return apiRequest({
    path: '/api/reports/dashboard',
    query: { from: query.from, to: query.to },
    schema: DashboardResponse,
  });
}

export async function exportTicketsCsv(query: TicketsReportQuery = {}): Promise<Blob> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.append(key, String(value));
  }
  const search = params.toString();
  const url = search ? `/api/reports/export?${search}` : '/api/reports/export';

  const headers: Record<string, string> = { Accept: 'text/csv' };
  const company = selectedCompany();
  if (company) headers[COMPANY_HEADER_NAME] = company;

  const response = await fetch(url, {
    method: 'GET',
    credentials: 'include',
    headers,
  });

  if (!response.ok) {
    let apiError: ApiError | null = null;
    try {
      const parsed = ApiError.safeParse(await response.json());
      if (parsed.success) apiError = parsed.data;
    } catch {
      // Non-JSON error body: fall back to status message.
    }
    throw new ApiRequestError(
      response.status,
      apiError,
      `Request failed with status ${response.status}`,
    );
  }

  return response.blob();
}
