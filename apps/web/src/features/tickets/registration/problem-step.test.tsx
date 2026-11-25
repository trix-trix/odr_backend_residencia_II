// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ProblemStep } from './problem-step';
import { emptyRegistration, type RegistrationValues } from './state';

function renderStep(
  values: RegistrationValues = emptyRegistration,
  errors: Record<string, string> = {},
) {
  const onChange = vi.fn();
  render(<ProblemStep values={values} errors={errors} onChange={onChange} />);
  return { onChange, field: screen.getByLabelText('Descreva o problema') };
}

afterEach(cleanup);

describe('ProblemStep', () => {
  it('renders the heading, the labelled field and an empty counter', () => {
    renderStep();

    expect(screen.getByRole('heading', { level: 2, name: 'Informar problema' })).toBeTruthy();
    expect(screen.getByLabelText('Descreva o problema')).toBeTruthy();
    expect(screen.getByText('0 de 255 caracteres')).toBeTruthy();
  });

  it('reports the typed text as a problem patch', () => {
    const { onChange, field } = renderStep();

    fireEvent.change(field, { target: { value: 'Oi' } });

    expect(onChange).toHaveBeenCalledWith({ problem: 'Oi' });
  });

  it('shows the error and marks the field invalid when the step has a problem', () => {
    const { field } = renderStep(emptyRegistration, { problem: 'Preencha este campo.' });

    expect(screen.getByText('Preencha este campo.')).toBeTruthy();
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(field.getAttribute('aria-describedby')).toContain(
      screen.getByText('Preencha este campo.').id,
    );
  });

  it('counts the characters of the current value', () => {
    renderStep({ ...emptyRegistration, problem: 'abc' });

    expect(screen.getByText('3 de 255 caracteres')).toBeTruthy();
  });

  it('limits the field to 255 characters', () => {
    const { field } = renderStep();

    expect(field.getAttribute('maxlength')).toBe('255');
  });

  it('defaults to Reclamação and lets the consumer switch to Denúncia', () => {
    const { onChange } = renderStep();

    const reclamacao = screen.getByRole('radio', { name: /Reclamação/ }) as HTMLInputElement;
    const denuncia = screen.getByRole('radio', { name: /Denúncia/ }) as HTMLInputElement;
    expect(reclamacao.checked).toBe(true);
    expect(denuncia.checked).toBe(false);

    fireEvent.click(denuncia);

    expect(onChange).toHaveBeenCalledWith({ type: 'DENUNCIA' });
  });
});
