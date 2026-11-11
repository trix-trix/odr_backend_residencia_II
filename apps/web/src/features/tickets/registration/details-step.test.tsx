// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DetailsStep } from './details-step';
import { emptyRegistration, type RegistrationValues } from './state';

afterEach(cleanup);

function renderStep(
  overrides: Partial<RegistrationValues> = {},
  errors: Record<string, string> = {},
) {
  const onChange = vi.fn();
  const values = { ...emptyRegistration, ...overrides };
  render(<DetailsStep values={values} errors={errors} onChange={onChange} />);
  return onChange;
}

describe('DetailsStep', () => {
  it('renders the four labelled fields', () => {
    renderStep();

    expect(screen.getByRole('heading', { level: 2, name: 'Adicionar detalhes' })).toBeTruthy();
    expect(screen.getByLabelText(/Detalhes do ocorrido/)).toBeTruthy();
    expect(screen.getByLabelText(/Data do ocorrido/)).toBeTruthy();
    expect(screen.getByLabelText(/Pessoas ou setores envolvidos/)).toBeTruthy();
    expect(screen.getByLabelText(/Solução que você propõe/)).toBeTruthy();
  });

  it('reports a change to the details as a patch', () => {
    const onChange = renderStep();

    fireEvent.change(screen.getByLabelText(/Detalhes do ocorrido/), {
      target: { value: 'x' },
    });

    expect(onChange).toHaveBeenCalledWith({ details: 'x' });
  });

  it('reports a change to the incident date as a patch', () => {
    const onChange = renderStep();

    fireEvent.change(screen.getByLabelText(/Data do ocorrido/), {
      target: { value: '2026-09-12' },
    });

    expect(onChange).toHaveBeenCalledWith({ incidentDate: '2026-09-12' });
  });

  it('caps the incident date at today in local time', () => {
    renderStep();

    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const dateInput = screen.getByLabelText(/Data do ocorrido/);

    expect(dateInput.getAttribute('max')).toBe(`${now.getFullYear()}-${month}-${day}`);
  });

  it('shows the date error and marks the date field invalid', () => {
    renderStep({}, { incidentDate: 'A data do ocorrido não pode estar no futuro.' });

    const dateInput = screen.getByLabelText(/Data do ocorrido/);
    expect(screen.getByText('A data do ocorrido não pode estar no futuro.')).toBeTruthy();
    expect(dateInput.getAttribute('aria-invalid')).toBe('true');
    expect(dateInput.getAttribute('aria-describedby')).toBeTruthy();
  });

  it('shows zero characters when the details are empty', () => {
    renderStep();

    expect(screen.getByText('0 de 10000 caracteres')).toBeTruthy();
  });

  it('counts the characters of the details', () => {
    renderStep({ details: 'abc' });

    expect(screen.getByText('3 de 10000 caracteres')).toBeTruthy();
  });
});
