// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ReviewStep } from './review-step';
import { emptyRegistration } from './state';

type Props = ComponentProps<typeof ReviewStep>;

const filled: Props['values'] = {
  ...emptyRegistration,
  problem: 'Cobrança duplicada',
  details: 'Duas vezes',
  incidentDate: '2026-09-12',
  involved: 'Financeiro',
  proposedSolution: 'Estorno',
};

function renderStep(overrides: Partial<Props> = {}) {
  const onEdit = vi.fn();
  const { container } = render(
    <ReviewStep
      values={emptyRegistration}
      files={[]}
      categoryName={null}
      errors={{}}
      onEdit={onEdit}
      {...overrides}
    />,
  );
  return { onEdit, container };
}

afterEach(cleanup);

describe('ReviewStep', () => {
  it('shows the filled answers, the category and the date as dd/mm/aaaa', () => {
    renderStep({ values: filled, categoryName: 'Cobrança indevida' });

    expect(screen.getByText('Reclamação')).toBeTruthy();
    expect(screen.getByText('Cobrança indevida')).toBeTruthy();
    expect(screen.getByText('Cobrança duplicada')).toBeTruthy();
    expect(screen.getByText('Duas vezes')).toBeTruthy();
    expect(screen.getByText('12/09/2026')).toBeTruthy();
    expect(screen.getByText('Financeiro')).toBeTruthy();
    expect(screen.getByText('Estorno')).toBeTruthy();
  });

  it('shows the fallbacks for empty answers and no attachments', () => {
    renderStep({ categoryName: null });

    expect(screen.getByText('Não escolhida')).toBeTruthy();
    expect(screen.getAllByText('Não informado')).toHaveLength(2);
    expect(screen.getAllByText('Não informada')).toHaveLength(2);
    expect(screen.getByText('Nenhum anexo')).toBeTruthy();
  });

  it('lists each attachment with its size', () => {
    renderStep({ files: [new File(['x'], 'foto.png', { type: 'image/png' })] });

    expect(screen.getByText('foto.png (1 B)')).toBeTruthy();
    expect(screen.queryByText('Nenhum anexo')).toBeNull();
  });

  it.each([
    ['Tipo', 'problem'],
    ['Problema', 'problem'],
    ['Categoria', 'category'],
    ['Data do ocorrido', 'details'],
    ['Anexos', 'media'],
  ] as const)('the "Editar %s" button goes back to the %s step', async (label, step) => {
    const { onEdit } = renderStep({ values: filled, categoryName: 'Cobrança indevida' });

    await userEvent.click(screen.getByRole('button', { name: `Editar ${label}` }));

    expect(onEdit).toHaveBeenCalledWith(step);
  });

  it('displays Denúncia when that ticket type was selected', () => {
    renderStep({ values: { ...filled, type: 'DENUNCIA' }, categoryName: 'Atendimento' });

    expect(screen.getByText('Denúncia')).toBeTruthy();
  });

  it('lists the errors in an alert', () => {
    renderStep({ errors: { problem: 'Preencha este campo.' } });

    const alert = screen.getByRole('alert');
    expect(within(alert).getByText('Corrija antes de enviar')).toBeTruthy();
    expect(within(alert).getByText('Preencha este campo.')).toBeTruthy();
  });

  it('shows no alert when there are no errors', () => {
    renderStep();

    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('renders the answers as text, never as HTML', () => {
    const { container } = renderStep({ values: { ...filled, problem: '<b>x</b>' } });

    expect(screen.getByText('<b>x</b>')).toBeTruthy();
    expect(container.querySelector('b')).toBeNull();
  });
});
