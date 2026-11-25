import { DashboardResponse, type DashboardQuery } from '@residencia/contracts';

import { apiRequest } from '@/lib/api/client';

export function getDashboardReport(query: DashboardQuery = {}): Promise<DashboardResponse> {
  return apiRequest({
    path: '/api/reports/dashboard',
    query: { from: query.from, to: query.to },
    schema: DashboardResponse,
  });
}
