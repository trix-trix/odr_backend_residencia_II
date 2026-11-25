// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AnonymousRegistrationResponse } from '@residencia/contracts';

import { registerAnonymous } from '@/features/auth/api';
import { ApiRequestError } from '@/lib/api/client';

import { AnonymousStart } from './anonymous-start';

vi.mock('@/features/auth/api', () => ({
  registerAnonymous: vi.fn(),
  login: vi.fn(),
  register: vi.fn(),
  fetchSession: vi.fn(),
  fetchMe: vi.fn(),
  loginWithKey: vi.fn(),
  logout: vi.fn(),
}));

const INTERNAL_ERROR = 'Algo deu errado do nosso lado. Tente novamente.';

const result: AnonymousRegistrationResponse = {
  account: {
    id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
    name: null,
    email: null,
    kind: 'CONSUMER',
    anonymous: true,
    scope: 'SELF',
    role: null,
    permissions: [],
  },
  accessKey: 'K7QM-4TXP-92HD',
};

function renderStart(onStarted = vi.fn()) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  render(<AnonymousStart onStarted={onStarted} />, { wrapper });
  return { onStarted };
}

function startButton(name: RegExp | string = 'Continuar sem login') {
  return screen.getByRole('button', { name });
}

beforeEach(() => {
  vi.mocked(registerAnonymous).mockReset();
});

afterEach(cleanup);

describe('AnonymousStart', () => {
  it('creates the anonymous account and reports the result', async () => {
    vi.mocked(registerAnonymous).mockResolvedValue(result);
    const { onStarted } = renderStart();

    await userEvent.click(startButton());

    await waitFor(() => expect(onStarted).toHaveBeenCalledWith(result));
    expect(registerAnonymous).toHaveBeenCalledOnce();
  });

  it('shows the internal error message and does not continue when the request fails', async () => {
    vi.mocked(registerAnonymous).mockRejectedValue(new ApiRequestError(500, null, 'x'));
    const { onStarted } = renderStart();

    await userEvent.click(startButton());

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(INTERNAL_ERROR);
    expect(onStarted).not.toHaveBeenCalled();
  });

  it('disables the button and shows progress while the request is pending', async () => {
    let resolveRegistration: (value: AnonymousRegistrationResponse) => void = () => {};
    vi.mocked(registerAnonymous).mockReturnValue(
      new Promise<AnonymousRegistrationResponse>((resolve) => {
        resolveRegistration = resolve;
      }),
    );
    const { onStarted } = renderStart();

    await userEvent.click(startButton());

    const pending = await screen.findByRole('button', { name: 'Criando acesso…' });
    expect((pending as HTMLButtonElement).disabled).toBe(true);

    resolveRegistration(result);
    await waitFor(() => expect(onStarted).toHaveBeenCalledWith(result));
  });
});
