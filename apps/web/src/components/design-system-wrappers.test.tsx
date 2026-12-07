// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, render, screen } from '@testing-library/react';
import { InboxIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { notify } from '@/lib/notify';

import { AppToaster } from './app-toaster';
import { MetricCard } from './metric-card';
import { PageHeader } from './page-header';
import { SectionHeader } from './section-header';
import { StatusPill, type StatusTone } from './status-pill';
import { SurfaceCard } from './surface-card';

afterEach(cleanup);

async function renderInRouter(node: ReactNode) {
  const rootRoute = createRootRoute();
  const index = createRoute({ getParentRoute: () => rootRoute, path: '/', component: () => node });
  const list = createRoute({ getParentRoute: () => rootRoute, path: '/reclamacoes' });
  const router = createRouter({
    routeTree: rootRoute.addChildren([index, list]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(<RouterProvider router={router} />);
  await router.load();
}

describe('SurfaceCard', () => {
  it('renders a div with the default variant and medium padding', () => {
    render(<SurfaceCard>Conteúdo</SurfaceCard>);

    const card = screen.getByText('Conteúdo');
    expect(card.tagName).toBe('DIV');
    expect(card.dataset.variant).toBe('default');
    expect(card.className).toContain('bg-(--surface-elevated)');
    expect(card.className).toContain('p-4');
    expect(card.className).toContain('transition-[border-color,background-color]');
    expect(card.className).not.toContain('transition-all');
  });

  it('renders as a section with the subtle variant and no padding', () => {
    render(
      <SurfaceCard as="section" variant="subtle" padding="none" aria-label="Painel">
        x
      </SurfaceCard>,
    );

    const card = screen.getByRole('region', { name: 'Painel' });
    expect(card.tagName).toBe('SECTION');
    expect(card.className).toContain('bg-(--surface-subtle)');
    expect(card.className).toContain('p-0');
  });

  it('gives the interactive variant a stronger border on hover and focus', () => {
    render(
      <SurfaceCard as="article" variant="interactive" padding="lg">
        y
      </SurfaceCard>,
    );

    const card = screen.getByRole('article');
    expect(card.className).toContain('hover:border-(--border-strong)');
    expect(card.className).toContain('p-6');
  });
});

describe('MetricCard', () => {
  it('shows label, value in tabular figures, caption and a toned icon', () => {
    const { container } = render(
      <MetricCard
        label="Abertos"
        value={42}
        caption="Últimos 30 dias"
        icon={InboxIcon}
        tone="info"
      />,
    );

    expect(screen.getByText('Abertos')).toBeTruthy();
    expect(screen.getByText('42').className).toContain('tabular-nums');
    expect(screen.getByText('Últimos 30 dias')).toBeTruthy();
    const chip = container.querySelector('[data-tone="info"]');
    expect(chip?.getAttribute('style')).toContain('var(--status-info-bg)');
    expect(chip?.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('replaces value and caption with skeletons while loading', () => {
    const { container } = render(
      <MetricCard label="Abertos" value={42} caption="Últimos 30 dias" loading />,
    );

    expect(screen.queryByText('42')).toBeNull();
    expect(screen.queryByText('Últimos 30 dias')).toBeNull();
    expect(screen.getByText('Carregando…')).toBeTruthy();
    expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(2);
  });

  it('is not interactive by default', () => {
    render(<MetricCard label="Total" value="1.234" />);

    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('Total').parentElement?.parentElement?.tagName).toBe('DIV');
  });

  it('becomes the link when rendered through render={}', () => {
    render(<MetricCard label="Total" value="7" render={<a href="/reclamacoes" />} />);

    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe('/reclamacoes');
    expect(link.className).toContain('focus-visible:outline-2');
    expect(link.className).toContain('focus-visible:outline-ring');
    expect(link.textContent).toContain('7');
  });
});

describe('PageHeader', () => {
  it('renders one h1 with eyebrow, description and actions', () => {
    render(
      <PageHeader
        eyebrow="Atendimento"
        title="Chamados"
        description="Fila do setor"
        actions={<button type="button">Novo</button>}
      />,
    );

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Chamados' })).toBeTruthy();
    expect(screen.getByText('Atendimento')).toBeTruthy();
    expect(screen.getByText('Fila do setor')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Novo' })).toBeTruthy();
  });

  it('puts the back link above the heading', async () => {
    await renderInRouter(
      <PageHeader backLink={{ to: '/reclamacoes', label: 'Chamados' }} title="Chamado #12" />,
    );

    const link = await screen.findByRole('link', { name: 'Voltar para Chamados' });
    expect(link.getAttribute('href')).toBe('/reclamacoes');
    expect(screen.getByRole('heading', { level: 1, name: 'Chamado #12' })).toBeTruthy();
  });
});

describe('SectionHeader', () => {
  it('renders an h2 by default with description and action', () => {
    render(
      <SectionHeader
        title="Resumo"
        titleId="resumo"
        description="Indicadores"
        action={<button type="button">Exportar</button>}
      />,
    );

    const heading = screen.getByRole('heading', { level: 2, name: 'Resumo' });
    expect(heading.id).toBe('resumo');
    expect(screen.getByText('Indicadores')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Exportar' })).toBeTruthy();
  });

  it('renders an h3 and a bottom rule when asked', () => {
    const { container } = render(<SectionHeader title="Detalhes" headingLevel="h3" bordered />);

    expect(screen.getByRole('heading', { level: 3, name: 'Detalhes' })).toBeTruthy();
    expect(container.querySelector('[data-slot="section-header"]')?.className).toContain(
      'border-b',
    );
  });
});

describe('StatusPill', () => {
  const tones: StatusTone[] = [
    'info',
    'routed',
    'active',
    'mediation',
    'warn',
    'success',
    'danger',
    'neutral',
  ];

  it.each(tones)('maps the %s tone to its semantic variables', (tone) => {
    render(<StatusPill tone={tone}>Status</StatusPill>);

    const pill = screen.getByText('Status');
    expect(pill.dataset.tone).toBe(tone);
    expect(pill.className).toContain(`bg-[var(--status-${tone}-bg)]`);
    expect(pill.className).toContain(`border-[var(--status-${tone}-border)]`);
    expect(pill.className).toContain(`text-[var(--status-${tone}-ink)]`);
    expect(pill.className).not.toContain('transition-all');
    expect(pill.className).not.toMatch(/(bg|text|border)-(emerald|blue|red|amber|green)-/);
  });

  it('renders a hidden icon and the compact size', () => {
    render(
      <StatusPill tone="success" icon={InboxIcon} compact>
        Resolvido
      </StatusPill>,
    );

    const pill = screen.getByText('Resolvido');
    expect(pill.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(pill.className).toContain('h-4');
  });
});

describe('AppToaster and notify', () => {
  it('does not throw when no toaster is mounted', () => {
    expect(() => notify.info('Sem toaster')).not.toThrow();
  });

  it.each([
    ['success', 'Salvo'],
    ['error', 'Falhou'],
    ['info', 'Aviso'],
    ['warning', 'Atenção'],
  ] as const)('shows a %s toast with its title and description', async (type, title) => {
    render(<AppToaster />);

    act(() => {
      notify[type](title, { description: `Detalhe ${type}` });
    });

    // High-priority toasts are also echoed in a live region, so the text may appear twice.
    expect((await screen.findAllByText(title)).length).toBeGreaterThan(0);
    expect(screen.getAllByText(`Detalhe ${type}`).length).toBeGreaterThan(0);
  });
});
