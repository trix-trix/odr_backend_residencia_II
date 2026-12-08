// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BreakdownCard, type BreakdownItem } from './breakdown-card';

const status: BreakdownItem[] = [
  { key: 'SUBMITTED', label: 'Registrado', count: 3 },
  { key: 'RESOLVED', label: 'Resolvido', count: 1 },
];

function card(title: string) {
  return screen.getByRole('heading', { name: title }).closest('[data-slot=card]') as HTMLElement;
}

describe('BreakdownCard', () => {
  // Reduced motion makes Recharts skip the entry animation, so shapes exist on the first paint.
  beforeEach(() => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (media) =>
        ({
          matches: media === '(prefers-reduced-motion: reduce)',
          media,
          addEventListener() {},
          removeEventListener() {},
        }) as unknown as MediaQueryList,
    );
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('draws horizontal bars with status colors behind an accessible list', async () => {
    render(<BreakdownCard title="Por situação" items={status} />);

    const chart = card('Por situação').querySelector('[data-slot=chart]')!;
    expect(chart.closest('[aria-hidden=true]')).toBeTruthy();
    await waitFor(() =>
      expect(chart.querySelectorAll('.recharts-bar-rectangle path')).toHaveLength(2),
    );
    const bars = chart.querySelectorAll('.recharts-bar-rectangle path');
    expect(bars[0]?.getAttribute('fill')).toBe('var(--chart-status-submitted)');
    expect(bars[1]?.getAttribute('fill')).toBe('var(--chart-status-resolved)');

    const items = within(card('Por situação')).getAllByRole('listitem');
    expect(items[0]?.textContent).toContain('1.Registrado3 (75%)');
    expect(items[1]?.textContent).toContain('2.Resolvido1 (25%)');
  });

  it('draws a donut with the pt-BR total in the center and palette colors', async () => {
    render(
      <BreakdownCard
        title="Por tipo"
        variant="donut"
        items={[
          { key: 'RECLAMACAO', label: 'Reclamação', count: 1200 },
          { key: 'DENUNCIA', label: 'Denúncia', count: 34 },
        ]}
      />,
    );

    const chart = card('Por tipo').querySelector('[data-slot=chart]')!;
    await waitFor(() =>
      expect(chart.querySelector('.recharts-text.font-heading')?.textContent).toBe('1.234'),
    );
    const sectors = chart.querySelectorAll('.recharts-pie-sector path');
    expect([...sectors].map((sector) => sector.getAttribute('fill'))).toEqual([
      'var(--chart-1)',
      'var(--chart-2)',
    ]);
    expect(within(card('Por tipo')).getByText('Reclamação')).toBeTruthy();
    expect(within(card('Por tipo')).getByText('Total: 1.234')).toBeTruthy();
  });

  it('numbers columns on the axis and keeps the full label as the tick title', async () => {
    const label = 'Atendimento especializado e acompanhamento de serviços';
    render(
      <BreakdownCard
        title="Por setor"
        variant="columns"
        items={[
          { key: 'a', label, count: 2 },
          { key: 'b', label: 'Sem setor', count: 0 },
        ]}
      />,
    );

    const chart = card('Por setor').querySelector('[data-slot=chart]')!;
    const tickSelector = '.recharts-xAxis-tick-labels .recharts-cartesian-axis-tick-label';
    await waitFor(() => expect(chart.querySelectorAll(tickSelector)).toHaveLength(2));
    const ticks = chart.querySelectorAll(tickSelector);
    expect([...ticks].map((tick) => tick.querySelector('text')?.textContent)).toEqual(['1', '2']);
    expect(ticks[0]?.querySelector('title')?.textContent).toBe(label);
    expect(within(card('Por setor')).getByText(label, { selector: 'li span' })).toBeTruthy();
  });

  it('colors satisfaction scores from amber to green', async () => {
    render(
      <BreakdownCard
        title="Satisfação"
        variant="columns"
        items={[1, 2, 3, 4, 5].map((score) => ({
          key: `SCORE_${score}`,
          label: `Nota ${score}`,
          count: 1,
        }))}
      />,
    );

    const chart = card('Satisfação').querySelector('[data-slot=chart]')!;
    await waitFor(() =>
      expect(chart.querySelectorAll('.recharts-bar-rectangle path')).toHaveLength(5),
    );
    const fills = [...chart.querySelectorAll('.recharts-bar-rectangle path')].map((bar) =>
      bar.getAttribute('fill'),
    );
    expect(fills).toEqual([
      'var(--chart-4)',
      'var(--chart-3)',
      'var(--chart-5)',
      'var(--chart-1)',
      'var(--chart-2)',
    ]);
  });

  it('shows the empty state without a chart when flagged empty or when every count is zero', () => {
    render(
      <>
        <BreakdownCard title="Sinalizado" items={status} empty />
        <BreakdownCard title="Zerado" items={[{ key: 'x', label: 'Nada', count: 0 }]} />
      </>,
    );

    for (const title of ['Sinalizado', 'Zerado']) {
      expect(within(card(title)).getByText('Sem dados no período.')).toBeTruthy();
      expect(card(title).querySelector('[data-slot=chart]')).toBeNull();
      expect(within(card(title)).queryByRole('list')).toBeNull();
    }
  });
});
