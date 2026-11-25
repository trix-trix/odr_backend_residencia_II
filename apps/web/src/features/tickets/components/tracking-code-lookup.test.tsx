// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiRequestError } from '@/lib/api/client';

const { navigate, lookup } = vi.hoisted(() => ({ navigate: vi.fn(), lookup: vi.fn() }));
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }));
vi.mock('@/features/tickets/api', () => ({ getTicketByTrackingCode: lookup }));

import { TrackingCodeLookupForm } from './tracking-code-lookup';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('TrackingCodeLookupForm', () => {
  it('validates a blank code without requesting the API', () => {
    render(<TrackingCodeLookupForm />);
    fireEvent.click(screen.getByRole('button', { name: 'Consultar' }));
    expect(screen.getByText('Informe o código de acompanhamento.')).toBeTruthy();
    expect(lookup).not.toHaveBeenCalled();
  });

  it('keeps the entered value and shows the uniform not-found message', async () => {
    lookup.mockRejectedValueOnce(new ApiRequestError(404, null, 'not found'));
    render(<TrackingCodeLookupForm />);
    const input = screen.getByLabelText('Código de acompanhamento') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'K7QM-4TXP-92HD' } });
    fireEvent.click(screen.getByRole('button', { name: 'Consultar' }));
    expect(
      await screen.findByText('Nenhum caso encontrado com esse código de acompanhamento.'),
    ).toBeTruthy();
    expect(input.value).toBe('K7QM-4TXP-92HD');
  });
});
