// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  AccountResponse,
  AuthSessionResponse,
  PublicCompanyBrandingResponse,
} from '@residencia/contracts';

import { clearBrandingTheme } from '@/features/branding/apply-branding';
import { createAppRouter } from '@/router';
import { resetCsrfToken } from '@/lib/api/client';

const conta: AccountResponse = {
  id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
  name: 'Ana Souza',
  email: 'ana@exemplo.com',
  kind: 'CONSUMER',
  anonymous: false,
  scope: 'SELF',
  role: null,
  permissions: [],
};

const empresa = { slug: 'minha-empresa', name: 'Minha Empresa Ltda' };
const visitante: AuthSessionResponse = {
  authenticated: false,
  account: null,
  company: empresa,
  staffSignIn: 'NONE',
};
const autenticada: AuthSessionResponse = {
  authenticated: true,
  account: { ...conta },
  company: empresa,
  staffSignIn: 'NONE',
};

/** A staff account; the menu follows its permissions, not its role. */
function equipe(permissions: AccountResponse['permissions']): AuthSessionResponse {
  return {
    authenticated: true,
    company: empresa,
    staffSignIn: 'NONE',
    account: {
      id: '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32',
      name: 'Marina Lopes',
      email: null,
      kind: 'EMPLOYEE',
      anonymous: false,
      scope: 'SECTOR',
      role: {
        id: '0d6f3a2e-4b1c-4e8a-8f2d-9c7e1a5b3f60',
        code: 'MEDIATOR',
        name: 'Mediadora',
        scope: 'SECTOR',
        permissions,
      },
      permissions,
    },
  };
}
const anonima: AuthSessionResponse = {
  authenticated: true,
  account: { ...conta, name: null, email: null, anonymous: true },
  company: empresa,
  staffSignIn: 'NONE',
};

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Stands in for the API, answering by URL. */
function stubServer(
  session: AuthSessionResponse | 'fails',
  options: { logoutFails?: boolean; branding?: PublicCompanyBrandingResponse | 'fails' } = {},
) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input.toString();
    const method = init?.method ?? 'GET';
    if (url === '/api/auth/session') {
      return session === 'fails' ? new Response(null, { status: 500 }) : json(session);
    }
    if (url === '/api/company/branding') {
      if (options.branding === 'fails') return new Response(null, { status: 500 });
      if (options.branding) return json(options.branding);
      return new Response(null, { status: 404 });
    }
    if (url === '/api/auth/csrf') return json({ headerName: 'X-CSRF-TOKEN', token: 't' });
    if (url === '/api/notifications/unread-count') return json({ count: 2 });
    if (url.startsWith('/api/tickets?') || url.startsWith('/api/notifications?')) {
      return json({ data: [], pagination: { page: 1, pageSize: 5, total: 0, totalPages: 0 } });
    }
    if (url === '/api/auth/logout' && method === 'POST') {
      return new Response(null, { status: options.logoutFails ? 500 : 204 });
    }
    return new Response(null, { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderApp(path = '/') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createAppRouter(queryClient, createMemoryHistory({ initialEntries: [path] }));
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

/** The account menu holds the greeting and the sign-out; open it as a person would. */
async function openAccountMenu(name = 'Ana Souza') {
  await userEvent.click(await screen.findByRole('button', { name: `Conta de ${name}` }));
}

/** Below 768px, where the sidebar is a drawer. */
function phone() {
  window.innerWidth = 375;
}

afterEach(() => {
  window.innerWidth = 1024;
  cleanup();
  clearBrandingTheme();
  window.history.pushState({}, '', '/');
  document.title = '';
  localStorage.clear();
  vi.unstubAllGlobals();
  resetCsrfToken();
});

describe('RootLayout', () => {
  it('uses the consumer navigation with a collapsible sidebar and sign-out', async () => {
    stubServer(autenticada);
    renderApp();

    const sidebar = within(
      await screen.findByRole('complementary', { name: 'Área do consumidor' }),
    );
    expect(sidebar.getByText('ODRCOM')).toBeTruthy();
    expect(sidebar.getByRole('button', { name: 'Conta de Ana Souza' })).toBeTruthy();
    expect(sidebar.queryByRole('link', { name: /Notificações/ })).toBeNull();
    const header = within(screen.getByRole('banner', { name: 'Cabeçalho da conta' }));
    const toggle = header.getByRole('button', { name: 'Menu lateral' });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    await userEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(sidebar.getByRole('link', { name: 'Minhas reclamações' })).toBeTruthy();
    expect(localStorage.getItem('odr-sidebar')).toBe('collapsed');
  });

  it('starts collapsed when that was the last choice, and Ctrl+B pins it open', async () => {
    localStorage.setItem('odr-sidebar', 'collapsed');
    stubServer(autenticada);
    renderApp();

    const toggle = await screen.findByRole('button', { name: 'Menu lateral' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    await userEvent.keyboard('{Control>}b{/Control}');
    await waitFor(() => expect(toggle.getAttribute('aria-expanded')).toBe('true'));
    expect(localStorage.getItem('odr-sidebar')).toBe('expanded');
  });

  it.each([
    ['a mouse', true, 'false'],
    ['a touch screen', false, 'true'],
  ])('previews the collapsed sidebar on hover only with %s', async (_, fine, collapsed) => {
    localStorage.setItem('odr-sidebar', 'collapsed');
    vi.stubGlobal('matchMedia', (media: string) => ({
      matches: fine && media.includes('hover'),
      media,
      addEventListener() {},
      removeEventListener() {},
    }));
    stubServer(autenticada);
    renderApp();

    const sidebar = await screen.findByRole('complementary', { name: 'Área do consumidor' });
    await userEvent.hover(sidebar);
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(sidebar.getAttribute('data-collapsed')).toBe(collapsed);

    await userEvent.unhover(sidebar);
    await waitFor(() => expect(sidebar.getAttribute('data-collapsed')).toBe('true'));
    // Hovering is a preview: the pinned choice stays.
    expect(localStorage.getItem('odr-sidebar')).toBe('collapsed');
  });

  it('shows the theme control and the current section in the header', async () => {
    stubServer(autenticada);
    renderApp('/reclamacoes/nova');

    const header = within(await screen.findByRole('banner', { name: 'Cabeçalho da conta' }));
    expect(header.getByRole('button', { name: 'Alternar tema' })).toBeTruthy();
    expect(await header.findByText('Nova reclamação')).toBeTruthy();
  });

  it('offers sign-in and sign-up to a visitor, with no navigation and no sign-out', async () => {
    stubServer(visitante);
    renderApp();

    const header = within(await screen.findByRole('banner'));
    expect(await header.findByRole('link', { name: 'Entrar' })).toBeTruthy();
    expect(header.getByRole('link', { name: 'Criar conta' })).toBeTruthy();
    expect(header.queryByRole('navigation', { name: 'Principal' })).toBeNull();
    expect(header.queryByRole('link', { name: 'Continuar sem login' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sair' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Conta de/ })).toBeNull();
  });

  it('keeps Trocar empresa out of the account menu and in the company menu', async () => {
    stubServer(autenticada);
    renderApp();

    await openAccountMenu();
    await screen.findByRole('menuitem', { name: 'Sair' });
    expect(screen.queryByRole('menuitem', { name: 'Trocar empresa' })).toBeNull();
    await userEvent.keyboard('{Escape}');

    await userEvent.click(screen.getByRole('button', { name: 'Opções da empresa' }));
    expect(
      (await screen.findByRole('menuitem', { name: 'Trocar empresa' })).getAttribute('href'),
    ).toBe('/');
  });

  it('greets a signed-in consumer by first name and hides the sign-in link', async () => {
    stubServer(autenticada);
    renderApp();

    await openAccountMenu();

    expect(screen.getByText('Ana Souza')).toBeTruthy();
    expect(screen.getByText('Consumidor')).toBeTruthy();
    expect(await within(await screen.findByRole('menu')).findByText('Olá, Ana')).toBeTruthy();
    expect(await screen.findByRole('menuitem', { name: 'Sair' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Entrar' })).toBeNull();
  });

  it('offers the complaint links to a signed-in account inside the main menu', async () => {
    stubServer(autenticada);
    renderApp();

    const nav = within(await screen.findByRole('navigation', { name: 'Principal' }));
    expect((await nav.findByRole('link', { name: 'Início' })).getAttribute('href')).toBe('/');
    expect(
      (await nav.findByRole('link', { name: 'Minhas reclamações' })).getAttribute('href'),
    ).toBe('/reclamacoes');
    expect(nav.getByRole('link', { name: 'Nova reclamação' }).getAttribute('href')).toBe(
      '/reclamacoes/nova',
    );
  });

  it('does not offer the complaint links to a visitor', async () => {
    stubServer(visitante);
    renderApp();

    await within(await screen.findByRole('banner')).findByRole('link', { name: 'Entrar' });
    expect(screen.queryByRole('link', { name: 'Minhas reclamações' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Nova reclamação' })).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Principal' })).toBeNull();
  });

  it('offers the notifications link with the unread count to a signed-in account', async () => {
    stubServer(autenticada);
    renderApp();

    const header = within(await screen.findByRole('banner'));
    const link = await header.findByRole('link', { name: 'Notificações, 2 não lidas' });
    expect(link.getAttribute('href')).toBe('/notificacoes');
  });

  it('does not offer notifications, or call the unread count, to a visitor', async () => {
    const fetchMock = stubServer(visitante);
    renderApp();

    const header = within(await screen.findByRole('banner'));
    await header.findByRole('link', { name: 'Entrar' });
    expect(header.queryByRole('link', { name: /^Notificações/ })).toBeNull();
    expect(
      fetchMock.mock.calls.some(([url]) => url.toString() === '/api/notifications/unread-count'),
    ).toBe(false);
  });

  it('shows the anonymous label for an anonymous account', async () => {
    stubServer(anonima);
    renderApp();

    await openAccountMenu('Acesso anônimo');

    expect(await within(await screen.findByRole('menu')).findByText('Acesso anônimo')).toBeTruthy();
  });

  it('offers a skip link to the main content', async () => {
    stubServer(visitante);
    renderApp();

    const skip = await screen.findByRole('link', { name: 'Ir para o conteúdo' });
    expect(skip.getAttribute('href')).toBe('#conteudo');
    expect(document.querySelector('a[href], button')).toBe(skip);
    expect(screen.getByRole('main').id).toBe('conteudo');
  });

  it('posts to the logout endpoint when the sign-out button is clicked', async () => {
    const fetchMock = stubServer(autenticada);
    renderApp();

    await openAccountMenu();
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Sair' }));

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) => url === '/api/auth/logout' && init?.method === 'POST',
        ),
      ).toBe(true),
    );
    // The mounted shell updates to visitor state immediately without a full page refresh.
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Conta de/ })).toBeNull();
      expect(screen.getAllByRole('link', { name: 'Entrar' }).length).toBeGreaterThan(0);
    });
  });

  it('offers the staff queue, and not the consumer links, to an employee who views assigned tickets', async () => {
    stubServer(equipe(['TICKET_VIEW_ASSIGNED']));
    renderApp();

    const nav = within(await screen.findByRole('navigation', { name: 'Principal' }));
    expect((await nav.findByRole('link', { name: 'Atendimentos' })).getAttribute('href')).toBe(
      '/atendimentos',
    );
    expect(nav.queryByRole('link', { name: 'Minhas reclamações' })).toBeNull();
    expect(nav.queryByRole('link', { name: 'Nova reclamação' })).toBeNull();
    expect(nav.queryByRole('link', { name: 'Mediações' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Conta de Marina Lopes' })).toBeTruthy();
    expect(screen.getByText('Mediadora')).toBeTruthy();
  });

  it('keeps employee navigation permission-filtered in the drawer with keyboard access', async () => {
    phone();
    stubServer(equipe(['TICKET_VIEW_ASSIGNED']));
    renderApp();

    const trigger = await screen.findByRole('button', { name: 'Menu lateral' });
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    const nav = within(await screen.findByRole('navigation', { name: 'Principal' }));
    expect(await nav.findByRole('link', { name: 'Início' })).toBeTruthy();
    expect(nav.getByRole('link', { name: 'Atendimentos' })).toBeTruthy();
    expect(nav.queryByRole('link', { name: 'Minhas reclamações' })).toBeNull();
    expect(nav.queryByRole('link', { name: 'Notificações' })).toBeNull();

    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(trigger.getAttribute('aria-expanded')).toBe('false'));
  });

  it('offers the climate survey to every employee, whatever the permissions', async () => {
    stubServer(equipe([]));
    renderApp();

    const nav = within(await screen.findByRole('navigation', { name: 'Principal' }));
    expect((await nav.findByRole('link', { name: 'Pesquisa de clima' })).getAttribute('href')).toBe(
      '/pesquisa-de-clima',
    );
    expect(nav.queryByRole('link', { name: 'Gestão do clima' })).toBeNull();
  });

  it('offers climate management only with CLIMATE_SURVEY_MANAGE', async () => {
    stubServer(equipe(['CLIMATE_SURVEY_MANAGE']));
    renderApp();

    const nav = within(await screen.findByRole('navigation', { name: 'Principal' }));
    expect((await nav.findByRole('link', { name: 'Gestão do clima' })).getAttribute('href')).toBe(
      '/pesquisa-de-clima/gestao',
    );
  });

  it('offers the mediations link to an employee who conducts mediations', async () => {
    stubServer(equipe(['MEDIATION_CONDUCT']));
    renderApp();

    const nav = within(await screen.findByRole('navigation', { name: 'Principal' }));
    expect((await nav.findByRole('link', { name: 'Mediações' })).getAttribute('href')).toBe(
      '/mediacoes',
    );
    expect(nav.queryByRole('link', { name: 'Atendimentos' })).toBeNull();
  });

  it('leaves mediations out of the menu while the feature is off', async () => {
    vi.stubEnv('VITE_MEDIATION', 'false');
    try {
      stubServer(equipe(['MEDIATION_CONDUCT', 'TICKET_VIEW_ASSIGNED']));
      renderApp();

      const nav = within(await screen.findByRole('navigation', { name: 'Principal' }));
      await nav.findByRole('link', { name: 'Atendimentos' });
      expect(nav.queryByRole('link', { name: 'Mediações' })).toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('does not offer the staff links to a consumer', async () => {
    stubServer(autenticada);
    renderApp();

    const nav = within(await screen.findByRole('navigation', { name: 'Principal' }));
    await nav.findByRole('link', { name: 'Minhas reclamações' });
    expect(nav.queryByRole('link', { name: 'Atendimentos' })).toBeNull();
    expect(nav.queryByRole('link', { name: 'Mediações' })).toBeNull();
    expect(nav.queryByRole('link', { name: 'Pesquisa de clima' })).toBeNull();
    expect(nav.queryByRole('link', { name: 'Gestão do clima' })).toBeNull();
  });

  it('offers the administration link to an employee who manages a section', async () => {
    stubServer(equipe(['SECTOR_MANAGE']));
    renderApp();

    const nav = within(await screen.findByRole('navigation', { name: 'Principal' }));
    expect((await nav.findByRole('link', { name: 'Administração' })).getAttribute('href')).toBe(
      '/administracao',
    );
  });

  it('does not offer the administration link to a consumer', async () => {
    stubServer(autenticada);
    renderApp();

    const nav = within(await screen.findByRole('navigation', { name: 'Principal' }));
    await nav.findByRole('link', { name: 'Minhas reclamações' });
    expect(nav.queryByRole('link', { name: 'Administração' })).toBeNull();
  });

  it('does not offer the administration link to an employee without admin permissions', async () => {
    stubServer(equipe(['MEDIATION_CONDUCT']));
    renderApp();

    const nav = within(await screen.findByRole('navigation', { name: 'Principal' }));
    await nav.findByRole('link', { name: 'Mediações' });
    expect(nav.queryByRole('link', { name: 'Administração' })).toBeNull();
  });

  it('offers the reports link before administration to an employee with REPORT_VIEW', async () => {
    stubServer(equipe(['REPORT_VIEW', 'SECTOR_MANAGE']));
    renderApp();

    const nav = within(await screen.findByRole('navigation', { name: 'Principal' }));
    const links = await nav.findAllByRole('link');
    const labels = links.map((link) => link.textContent);
    expect(nav.getByRole('link', { name: 'Relatórios' }).getAttribute('href')).toBe('/relatorios');
    expect(labels.indexOf('Relatórios')).toBeLessThan(labels.indexOf('Administração'));
  });

  it('hides the reports link without REPORT_VIEW', async () => {
    stubServer(equipe(['TICKET_VIEW_ASSIGNED']));
    renderApp();

    const nav = within(await screen.findByRole('navigation', { name: 'Principal' }));
    await nav.findByRole('link', { name: 'Atendimentos' });
    expect(nav.queryByRole('link', { name: 'Relatórios' })).toBeNull();
  });

  it('titles the header with the company trade name, not its slug', async () => {
    window.history.pushState({}, '', '/e/minha-empresa/');
    stubServer(visitante);
    renderApp();

    const header = within(await screen.findByRole('banner'));
    const title = await header.findByRole('link', { name: 'Minha Empresa Ltda' });
    expect(title.getAttribute('href')).toBe('/');
    expect(header.queryByText('minha-empresa')).toBeNull();
    expect(header.queryByText('ODRCOM Residência')).toBeNull();
  });

  it('falls back to the slug in the address when the session cannot be loaded', async () => {
    window.history.pushState({}, '', '/e/minha-empresa/');
    stubServer('fails');
    renderApp();

    const header = within(await screen.findByRole('banner'));
    expect(await header.findByRole('link', { name: 'minha-empresa' })).toBeTruthy();
  });

  it('shows a skeleton, not the slug, while the company name loads', async () => {
    window.history.pushState({}, '', '/e/minha-empresa/');
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => {})),
    );
    renderApp();

    const header = within(await screen.findByRole('banner'));
    expect(header.queryByText('minha-empresa')).toBeNull();
    expect(header.getByRole('button', { name: 'Opções da empresa' })).toBeTruthy();
  });

  it('credits the product in the footer', async () => {
    stubServer(visitante);
    renderApp();

    const footer = within(await screen.findByRole('contentinfo'));
    expect(footer.getByText('Atendimento por ODRCOM Residência')).toBeTruthy();
  });

  it('marks the current page in the navigation', async () => {
    stubServer(autenticada);
    renderApp('/reclamacoes/nova');

    const nav = within(await screen.findByRole('navigation', { name: 'Principal' }));
    expect(
      (await nav.findByRole('link', { name: 'Nova reclamação' })).getAttribute('aria-current'),
    ).toBe('page');
    expect(nav.getByRole('link', { name: 'Nova reclamação' }).className).toContain(
      'aria-[current=page]:bg-sidebar-primary',
    );
    expect(nav.getByRole('link', { name: 'Nova reclamação' }).className).toContain(
      'aria-[current=page]:text-sidebar-primary-foreground',
    );
    expect(
      nav.getByRole('link', { name: 'Minhas reclamações' }).getAttribute('aria-current'),
    ).toBeNull();
  });

  it('sets the tab title from the route', async () => {
    stubServer(visitante);
    renderApp('/entrar');

    await waitFor(() => expect(document.title).toBe('Entrar · Minha Empresa Ltda'));
  });

  it('holds navigation and account in a drawer that closes after a link', async () => {
    phone();
    stubServer(autenticada);
    renderApp();

    expect(screen.queryByRole('navigation', { name: 'Principal' })).toBeNull();
    await userEvent.click(await screen.findByRole('button', { name: 'Menu lateral' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Menu' }));
    expect(dialog.getByRole('complementary', { name: 'Área do consumidor' })).toBeTruthy();
    expect(dialog.getByRole('button', { name: 'Conta de Ana Souza' })).toBeTruthy();

    const menu = within(dialog.getByRole('navigation', { name: 'Principal' }));
    await userEvent.click(menu.getByRole('link', { name: 'Nova reclamação' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('gives visitors direct public links without the sidebar or mobile sheet', async () => {
    stubServer(visitante);
    renderApp();

    const header = within(await screen.findByRole('banner'));
    expect(await header.findByRole('link', { name: 'Entrar' })).toBeTruthy();
    expect(header.getByRole('link', { name: 'Criar conta' })).toBeTruthy();
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(header.queryByRole('button', { name: 'Abrir menu de navegação' })).toBeNull();
    const footer = within(screen.getByRole('contentinfo'));
    expect(footer.getByRole('link', { name: 'Trocar empresa' }).getAttribute('href')).toBe('/');
    expect(footer.getByRole('link', { name: 'Acesso de funcionários' }).getAttribute('href')).toBe(
      '/funcionarios',
    );
  });

  it('reserves the place of the navigation while the session loads', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => {})),
    );
    renderApp();

    const header = within(await screen.findByRole('banner'));
    expect(header.queryByRole('navigation')).toBeNull();
    expect(header.queryByRole('link', { name: 'Entrar' })).toBeNull();
  });

  it('says so, and offers to retry, when the session cannot be loaded', async () => {
    const fetchMock = stubServer('fails');
    renderApp();

    const header = within(await screen.findByRole('banner'));
    expect(await header.findByText('Não foi possível carregar o menu.')).toBeTruthy();
    expect(header.queryByRole('navigation')).toBeNull();
    const before = fetchMock.mock.calls.length;
    await userEvent.click(header.getByRole('button', { name: 'Recarregar' }));
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(before));
  });

  it('tells the person when signing out fails', async () => {
    stubServer(autenticada, { logoutFails: true });
    renderApp();

    await openAccountMenu();
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Sair' }));

    const alert = await within(
      screen.getByRole('banner', { name: 'Cabeçalho da conta' }),
    ).findByRole('alert');
    expect(alert.textContent).toContain('Tentar de novo');
    expect(within(alert).getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
  });

  it('applies public branding colors to the root element and cleans up on unmount', async () => {
    stubServer(visitante, {
      branding: {
        slug: 'minha-empresa',
        tradeName: 'Minha Empresa Ltda',
        logoUrl: null,
        primaryColor: '#0f766e',
        secondaryColor: '#fef08a',
        backgroundColor: '#f8fafc',
        termsOfUse: null,
        supportChannels: null,
      },
    });
    renderApp();

    await waitFor(() =>
      expect(document.documentElement.style.getPropertyValue('--primary')).toBe('#0f766e'),
    );
    expect(document.documentElement.style.getPropertyValue('--primary-foreground')).toBe('#ffffff');
    expect(document.documentElement.style.getPropertyValue('--secondary')).toBe('#fef08a');
    expect(document.documentElement.style.getPropertyValue('--secondary-foreground')).toBe(
      '#111827',
    );
    expect(document.documentElement.style.getPropertyValue('--background')).toBe('#f8fafc');
    expect(document.documentElement.style.getPropertyValue('--foreground')).toBe('#111827');

    cleanup();
    expect(document.documentElement.style.getPropertyValue('--primary')).toBe('');
    expect(document.documentElement.style.getPropertyValue('--background')).toBe('');
  });

  it('renders the company logo in the sidebar and falls back to ODR if the image errors', async () => {
    stubServer(autenticada, {
      branding: {
        slug: 'minha-empresa',
        tradeName: 'Minha Empresa Ltda',
        logoUrl: 'https://cdn.exemplo.com.br/logo.png',
        primaryColor: null,
        secondaryColor: null,
        backgroundColor: null,
        termsOfUse: null,
        supportChannels: null,
      },
    });
    renderApp();

    const sidebar = await screen.findByRole('complementary', { name: 'Área do consumidor' });
    const logo = await within(sidebar).findByAltText('Logo de Minha Empresa Ltda');
    expect(logo.getAttribute('src')).toBe('https://cdn.exemplo.com.br/logo.png');
    expect(within(sidebar).queryByText('ODRCOM')).toBeNull();

    fireEvent.error(logo);
    expect(await within(sidebar).findByText('ODRCOM')).toBeTruthy();
  });

  it('ignores unsafe non-http logo URLs and keeps the default ODR mark', async () => {
    stubServer(autenticada, {
      branding: {
        slug: 'minha-empresa',
        tradeName: 'Minha Empresa Ltda',
        logoUrl: 'javascript:alert(1)',
        primaryColor: null,
        secondaryColor: null,
        backgroundColor: null,
        termsOfUse: null,
        supportChannels: null,
      },
    });
    renderApp();

    const sidebar = await screen.findByRole('complementary', { name: 'Área do consumidor' });
    await waitFor(() => expect(within(sidebar).getByText('ODRCOM')).toBeTruthy());
    expect(within(sidebar).queryByRole('img')).toBeNull();
  });

  it('opens footer dialogs for terms of use and support channels as plain text', async () => {
    stubServer(visitante, {
      branding: {
        slug: 'minha-empresa',
        tradeName: 'Minha Empresa Ltda',
        logoUrl: null,
        primaryColor: null,
        secondaryColor: null,
        backgroundColor: null,
        termsOfUse: 'Linha 1\n<script>alert(1)</script>',
        supportChannels: 'Telefone: 0800 555 0101',
      },
    });
    renderApp();

    const footer = within(await screen.findByRole('contentinfo'));
    expect(await footer.findByText('Minha Empresa Ltda')).toBeTruthy();

    await userEvent.click(await footer.findByRole('button', { name: 'Termos de uso' }));
    const termsDialog = within(await screen.findByRole('dialog'));
    expect(termsDialog.getByRole('heading', { name: 'Termos de uso' })).toBeTruthy();
    expect(termsDialog.getByText(/<script>alert\(1\)<\/script>/)).toBeTruthy();
    expect(screen.getByRole('dialog').querySelector('script')).toBeNull();

    await userEvent.click(termsDialog.getByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await userEvent.click(footer.getByRole('button', { name: 'Canais de atendimento' }));
    const supportDialog = within(await screen.findByRole('dialog'));
    expect(supportDialog.getByRole('heading', { name: 'Canais de atendimento' })).toBeTruthy();
    expect(supportDialog.getByText('Telefone: 0800 555 0101')).toBeTruthy();
  });
});
