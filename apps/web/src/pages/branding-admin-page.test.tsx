// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  AccountResponse,
  AdminCompanyBrandingResponse,
  AuthSessionResponse,
} from '@residencia/contracts';

import { resetCsrfToken } from '@/lib/api/client';
import { createAppRouter } from '@/router';

const COMPANY_ID = '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10';

const adminAccount: AccountResponse = {
  id: '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32',
  name: 'Marina Lopes',
  email: null,
  kind: 'EMPLOYEE',
  anonymous: false,
  scope: 'INSTALLATION',
  role: {
    id: '6c5d1f44-9e3a-4f2b-8da4-5a8c3b1e0f43',
    code: 'ADMIN',
    name: 'Administradora',
    scope: 'INSTALLATION',
    permissions: ['INSTALLATION_CONFIGURE'],
  },
  permissions: ['INSTALLATION_CONFIGURE'],
};

const adminSession: AuthSessionResponse = {
  authenticated: true,
  account: adminAccount,
  company: { slug: 'acme', name: 'Acme Comércio' },
  staffSignIn: 'NONE',
};

const withoutPermissionSession: AuthSessionResponse = {
  authenticated: true,
  account: { ...adminAccount, role: null, permissions: [] },
  company: { slug: 'acme', name: 'Acme Comércio' },
  staffSignIn: 'NONE',
};

const baseBranding: AdminCompanyBrandingResponse = {
  companyId: COMPANY_ID,
  slug: 'acme',
  legalName: 'Acme Comércio e Serviços Ltda',
  tradeName: 'Acme Comércio',
  cpfCnpj: '11222333000181',
  logoUrl: 'https://cdn.acme.com.br/logo.png',
  primaryColor: '#1d4ed8',
  secondaryColor: '#e2e8f0',
  backgroundColor: null,
  termsOfUse: 'Termos atuais da empresa.',
  supportChannels: 'SAC: 0800 123 4567',
  updatedAt: null,
  version: null,
};

interface RecordedCall {
  url: string;
  method: string;
  body: unknown;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderApp(
  options: {
    session?: AuthSessionResponse;
    getBranding?: () => Response | Promise<Response>;
    patchBranding?: (body: unknown) => Response | Promise<Response>;
  } = {},
) {
  const calls: RecordedCall[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = init?.body === undefined ? undefined : JSON.parse(String(init.body));
      calls.push({ url, method, body });

      if (url.includes('/api/auth/session')) return json(options.session ?? adminSession);
      if (url.includes('/api/auth/csrf')) {
        return json({ headerName: 'X-CSRF-TOKEN', token: 't' });
      }
      if (url === '/api/admin/branding' && method === 'GET') {
        return options.getBranding ? options.getBranding() : json(baseBranding);
      }
      if (url === '/api/admin/branding' && method === 'PATCH') {
        if (options.patchBranding) return options.patchBranding(body);
        const patch = (body ?? {}) as Record<string, string | null>;
        return json({
          ...baseBranding,
          ...patch,
          updatedAt: '2026-10-05T14:30:00.000Z',
        });
      }
      return json({ message: 'nao encontrado', fieldErrors: {} }, 404);
    }),
  );

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createAppRouter(
    queryClient,
    createMemoryHistory({ initialEntries: ['/administracao/identidade'] }),
  );
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, calls };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetCsrfToken();
});

describe('BrandingAdminPage', () => {
  it('shows a loading skeleton while the branding request is pending', async () => {
    renderApp({ getBranding: () => new Promise<Response>(() => {}) });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Identidade visual' }),
    ).toBeTruthy();
    expect(document.querySelector('[aria-busy="true"]')).toBeTruthy();
  });

  it('shows a retryable error when loading branding fails', async () => {
    let attempts = 0;
    renderApp({
      getBranding: () => {
        attempts += 1;
        return attempts === 1
          ? json({ message: 'indisponivel', fieldErrors: {} }, 503)
          : json(baseBranding);
      },
    });

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(
      'O serviço está temporariamente indisponível. Tente novamente em alguns minutos.',
    );

    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByText('Acme Comércio e Serviços Ltda')).toBeTruthy();
    expect(attempts).toBe(2);
  });

  it('renders read-only company summary, initial values, and disables submit when unchanged', async () => {
    const { calls } = renderApp();

    expect(await screen.findByText('Acme Comércio e Serviços Ltda')).toBeTruthy();
    expect(screen.getByText('11.222.333/0001-81')).toBeTruthy();
    expect(screen.getByText('Ainda não personalizada')).toBeTruthy();

    expect((screen.getByLabelText('URL do logotipo') as HTMLInputElement).value).toBe(
      'https://cdn.acme.com.br/logo.png',
    );
    expect((screen.getByLabelText('Cor principal') as HTMLInputElement).value).toBe('#1d4ed8');
    expect((screen.getByLabelText('Cor secundária') as HTMLInputElement).value).toBe('#e2e8f0');
    expect((screen.getByLabelText('Cor de fundo') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Termos de uso') as HTMLTextAreaElement).value).toBe(
      'Termos atuais da empresa.',
    );
    expect((screen.getByLabelText('Canais de atendimento') as HTMLTextAreaElement).value).toBe(
      'SAC: 0800 123 4567',
    );

    const submit = screen.getByRole('button', { name: 'Salvar alterações' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    expect(calls.some((call) => call.method === 'PATCH')).toBe(false);
  });

  it('sends a minimal PATCH with only changed fields and null for cleared fields', async () => {
    const { calls } = renderApp();

    const primaryInput = (await screen.findByLabelText('Cor principal')) as HTMLInputElement;
    await userEvent.clear(primaryInput);
    await userEvent.type(primaryInput, '#AA11BB');

    await userEvent.click(screen.getByRole('button', { name: 'Usar padrão para cor secundária' }));
    await userEvent.click(screen.getByRole('button', { name: 'Limpar URL do logotipo' }));

    const submit = screen.getByRole('button', { name: 'Salvar alterações' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(false);
    await userEvent.click(submit);

    await waitFor(() => expect(calls.some((call) => call.method === 'PATCH')).toBe(true));
    const patch = calls.find((call) => call.method === 'PATCH');
    expect(patch?.url).toBe('/api/admin/branding');
    expect(patch?.body).toEqual({
      logoUrl: null,
      primaryColor: '#aa11bb',
      secondaryColor: null,
      version: null,
    });

    expect(await screen.findByRole('status')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain(
      'Identidade visual salva com sucesso.',
    );
    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: 'Salvar alterações' }) as HTMLButtonElement).disabled,
      ).toBe(true),
    );
  });

  it('validates invalid color and logo URL on the client and sends no PATCH', async () => {
    const { calls } = renderApp();

    const logoInput = (await screen.findByLabelText('URL do logotipo')) as HTMLInputElement;
    await userEvent.clear(logoInput);
    await userEvent.type(logoInput, 'javascript:alert(1)');

    const primaryInput = screen.getByLabelText('Cor principal') as HTMLInputElement;
    await userEvent.clear(primaryInput);
    await userEvent.type(primaryInput, '#123');

    await userEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));

    expect(
      await screen.findByText('Informe um endereço válido começando com http:// ou https://.'),
    ).toBeTruthy();
    expect(
      screen.getByText('Use uma cor hexadecimal no formato #rrggbb (ex.: #1a2b3c).'),
    ).toBeTruthy();
    expect(calls.some((call) => call.method === 'PATCH')).toBe(false);
  });

  it('shows a reload prompt on 409 optimistic-lock conflict and reloads when clicked', async () => {
    let getCalls = 0;
    renderApp({
      getBranding: () => {
        getCalls += 1;
        return json({
          ...baseBranding,
          termsOfUse: getCalls === 1 ? 'Termos antigos' : 'Termos atualizados por outro admin',
        });
      },
      patchBranding: () =>
        json(
          { message: 'Company branding changed meanwhile; reload and try again', fieldErrors: {} },
          409,
        ),
    });

    const termsInput = (await screen.findByLabelText('Termos de uso')) as HTMLTextAreaElement;
    await userEvent.type(termsInput, ' + alteração');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Recarregue os dados');

    await userEvent.click(screen.getByRole('button', { name: 'Recarregar dados' }));

    await waitFor(() =>
      expect((screen.getByLabelText('Termos de uso') as HTMLTextAreaElement).value).toBe(
        'Termos atualizados por outro admin',
      ),
    );
  });

  it('falls back gracefully when the logo preview image fails to load and retries on URL change', async () => {
    renderApp();

    const previewImg = await screen.findByAltText('Prévia do logotipo de Acme Comércio');
    fireEvent.error(previewImg);

    expect(
      await screen.findByText(/Não foi possível carregar a imagem desse endereço/i),
    ).toBeTruthy();

    const logoInput = screen.getByLabelText('URL do logotipo') as HTMLInputElement;
    await userEvent.clear(logoInput);
    await userEvent.type(logoInput, 'https://cdn.acme.com.br/logo-novo.png');

    expect(
      (await screen.findByAltText('Prévia do logotipo de Acme Comércio')).getAttribute('src'),
    ).toBe('https://cdn.acme.com.br/logo-novo.png');
  });

  it('redirects an account without INSTALLATION_CONFIGURE back to the home page', async () => {
    const { router } = renderApp({ session: withoutPermissionSession });

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('links back to the administration menu', async () => {
    renderApp();

    const link = await screen.findByRole('link', { name: 'Voltar para Administração' });
    expect(link.getAttribute('href')).toBe('/administracao');
  });
});
