import { useQuery } from '@tanstack/react-query';

import type { DashboardQuery } from '@residencia/contracts';

import { getDashboardReport } from './api';

export const reportKeys = {
  all: ['reports'] as const,
  dashboard: (query: DashboardQuery) => ['reports', 'dashboard', query] as const,
};

export function useDashboardReport(query: DashboardQuery, enabled = true) {
  return useQuery({
    queryKey: reportKeys.dashboard(query),
    queryFn: () => getDashboardReport(query),
    enabled,
  });
}
