// @vitest-environment jsdom
import type { CategoryResponse } from '@residencia/contracts';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CategoryStep } from './category-step';
import { emptyRegistration } from './state';

const COBRANCA: CategoryResponse = {
  id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
  name: 'Cobrança indevida',
  description: 'Valores cobrados a mais',
  defaultSectorId: null,
  defaultPriority: null,
  enabled: true,
  version: 0,
};
const OUTROS: CategoryResponse = {
  id: '4a3b9d22-7c1e-4d0f-8b82-3e6a1f9c8d21',
  name: 'Outros',
  description: null,
  defaultSectorId: null,
  defaultPriority: null,
  enabled: true,
  version: 0,
};
const ANTIGA: CategoryResponse = {
  id: '5c1d7e33-8a2f-4b6e-9c04-7f3a2b1d9e52',
  name: 'Antiga',
  description: null,
  defaultSectorId: null,
  defaultPriority: null,
  enabled: false,
  version: 0,
};

type Props = Parameters<typeof CategoryStep>[0];

function renderStep(overrides: Partial<Props> = {}) {
  const onChange = vi.fn();
  const onRetry = vi.fn();
  const { container } = render(
    <CategoryStep
      values={emptyRegistration}
      errors={{}}
      onChange={onChange}
      categories={[COBRANCA, OUTROS, ANTIGA]}
      loading={false}
      loadError={null}
      onRetry={onRetry}
      {...overrides}
    />,
  );
  return { onChange, onRetry, container };
}

afterEach(cleanup);

describe('CategoryStep', () => {
  it('lists the enabled categories and leaves out the disabled one', () => {
    renderStep();

    expect(screen.getByRole('radio', { name: /Cobrança indevida/ })).toBeTruthy();
    expect(screen.getByRole('radio', { name: /Outros/ })).toBeTruthy();
    expect(screen.queryByText('Antiga')).toBeNull();
  });

  it('shows the description of a category that has one', () => {
    renderStep();

    expect(screen.getByText('Valores cobrados a mais')).toBeTruthy();
  });

  it('reports the chosen category id', async () => {
    const user = userEvent.setup();
    const { onChange } = renderStep();

    await user.click(screen.getByRole('radio', { name: /Outros/ }));

    expect(onChange).toHaveBeenCalledWith({ categoryId: OUTROS.id });
  });

  it('marks the option that matches values.categoryId as checked', () => {
    renderStep({ values: { ...emptyRegistration, categoryId: OUTROS.id } });

    const outros = screen.getByRole('radio', { name: /Outros/ }) as HTMLInputElement;
    expect(outros.checked).toBe(true);
    expect((screen.getByRole('radio', { name: /Cobrança/ }) as HTMLInputElement).checked).toBe(
      false,
    );
  });

  it('shows a busy placeholder and no options while loading', () => {
    const { container } = renderStep({ loading: true });

    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(3);
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
  });

  it('shows the load error as an alert and retries on request', async () => {
    const user = userEvent.setup();
    const { onRetry } = renderStep({ loadError: 'Falhou' });

    expect(screen.getByRole('alert').textContent).toContain('Falhou');
    expect(screen.queryAllByRole('radio')).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('says so when there are no enabled categories', () => {
    renderStep({ categories: [ANTIGA] });

    expect(screen.getByText('Nenhuma categoria disponível no momento.')).toBeTruthy();
  });

  it('shows the category error and links it to the group', () => {
    renderStep({ errors: { categoryId: 'Escolha uma categoria.' } });

    const message = screen.getByText('Escolha uma categoria.');
    const group = screen.getByRole('group');
    expect(group.getAttribute('aria-invalid')).toBe('true');
    expect(group.getAttribute('aria-describedby')).toBe(message.id);
  });
});
