// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  AccountResponse,
  AuditLogEntry,
  AuditLogPage,
  AuthSessionResponse,
} from '@residencia/contracts';

import { resetCsrfToken } from '@/lib/api/client';
import { createAppRouter } from '@/router';

import { describeEntry } from '@/features/admin/describe-audit-entry';

const ADMIN_ID = '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32';
const CARGO_ID = '6c5d1f44-9e3a-4f2b-8da4-5a8c3b1e0f43';

const equipe: AccountResponse = {
  id: ADMIN_ID,
  name: 'Marina Lopes',
  email: null,
  kind: 'EMPLOYEE',
  anonymous: false,
  scope: 'INSTALLATION',
  role: {
    id: CARGO_ID,
    code: null,
    name: 'Gestora',
    scope: 'INSTALLATION',
    permissions: ['INSTALLATION_CONFIGURE'],
  },
  permissions: ['INSTALLATION_CONFIGURE'],
};

const sessao: AuthSessionResponse = {
  authenticated: true,
  account: equipe,
  company: { slug: 'acme', name: 'Acme' },
  staffSignIn: 'NONE',
};

const exportacao: AuditLogEntry = {
  id: '1e0a6a3c-2b4d-4f5e-8a9b-0c1d2e3f4a5b',
  employeeId: ADMIN_ID,
  employeeName: 'Marina Lopes',
  action: 'REPORT_EXPORTED',
  targetType: 'REPORT',
  targetId: null,
  metadata: { format: 'CSV', rowCount: 12, filters: {} },
  createdAt: '2026-11-30T14:05:00.000Z',
};

function pagina(data: AuditLogEntry[], totalPages = 1): AuditLogPage {
  return { data, pagination: { page: 1, pageSize: 20, total: data.length, totalPages } };
}

function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderApp(opcoes: { auditoria?: () => Response } = {}) {
  const urls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      urls.push(url);
      if (url.includes('/api/auth/session')) return json(sessao);
      if (url.startsWith('/api/admin/audit')) {
        return opcoes.auditoria ? opcoes.auditoria() : json(pagina([exportacao]));
      }
      if (url.startsWith('/api/admin/employees')) {
        return json({ data: [], pagination: { page: 1, pageSize: 100, total: 0, totalPages: 0 } });
      }
      if (url === '/api/admin/roles') return json([]);
      return json({ message: 'nao encontrado', fieldErrors: {} }, 404);
    }),
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createAppRouter(
    queryClient,
    createMemoryHistory({ initialEntries: ['/administracao/auditoria'] }),
  );
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { urls };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetCsrfToken();
});

describe('AuditAdminPage', () => {
  it('lists each entry with its action, author and what changed', async () => {
    renderApp();

    expect(await screen.findByRole('heading', { level: 1, name: 'Auditoria' })).toBeTruthy();
    expect(await screen.findByText('Relatório exportado')).toBeTruthy();
    expect(screen.getByText('Por Marina Lopes')).toBeTruthy();
    expect(screen.getByText('12 chamados exportados')).toBeTruthy();
  });

  it('sends the chosen action as a filter and starts again from the first page', async () => {
    const { urls } = renderApp();
    await screen.findByText('Relatório exportado');

    await userEvent.selectOptions(screen.getByLabelText('Ação'), 'EMPLOYEE_UPDATED');

    await waitFor(() =>
      expect(urls.some((url) => url.includes('action=EMPLOYEE_UPDATED'))).toBe(true),
    );
    const last = urls.filter((url) => url.startsWith('/api/admin/audit')).at(-1);
    expect(last).toContain('page=1');
  });

  it('does not send an inverted date range and says why', async () => {
    const { urls } = renderApp();
    await screen.findByText('Relatório exportado');

    await userEvent.type(screen.getByLabelText('De'), '2026-11-30');
    await userEvent.type(screen.getByLabelText('Até'), '2026-11-01');

    expect(await screen.findByText(/data inicial precisa ser anterior/)).toBeTruthy();
    const last = urls.filter((url) => url.startsWith('/api/admin/audit')).at(-1);
    expect(last).not.toContain('from=');
  });

  it('shows an empty state when nothing matches', async () => {
    renderApp({ auditoria: () => json(pagina([])) });

    expect(await screen.findByText('Nenhum registro encontrado.')).toBeTruthy();
  });
});

describe('describeEntry', () => {
  it('names the role from the list when the entry only carries its id', () => {
    const entry: AuditLogEntry = {
      ...exportacao,
      action: 'ROLE_PERMISSIONS_UPDATED',
      targetType: 'ROLE',
      targetId: CARGO_ID,
      metadata: { permissions: ['TICKET_VIEW_ALL'] },
    };
    expect(describeEntry(entry, new Map([[CARGO_ID, 'Gestora']]))).toEqual([
      'Cargo: Gestora',
      '1 permissão',
    ]);
  });

  it('describes an employee change by name and status', () => {
    const entry: AuditLogEntry = {
      ...exportacao,
      action: 'EMPLOYEE_UPDATED',
      targetType: 'EMPLOYEE',
      metadata: { name: 'João Souza', enabled: false },
    };
    expect(describeEntry(entry, new Map())).toEqual(['Funcionário: João Souza', 'Desativado']);
  });
});
