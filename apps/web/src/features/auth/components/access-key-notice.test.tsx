// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AccessKeyNotice } from './access-key-notice';

const KEY = '48291037';
const WARNING =
  'Guarde esta chave em local seguro. Ela é sua senha de retorno ao sistema, é exibida apenas uma vez e não pode ser recuperada.';
const COPY_FAILED = 'Não foi possível copiar. Selecione a chave e copie manualmente.';

function setClipboard(writeText: ReturnType<typeof vi.fn>) {
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  });
}

function continueButton() {
  return screen.getByRole('button', { name: 'Continuar' });
}

afterEach(cleanup);

describe('AccessKeyNotice', () => {
  it('shows the key once, with the warning that it cannot be recovered', () => {
    render(<AccessKeyNotice accessKey={KEY} onConfirm={vi.fn()} />);

    expect(screen.getByRole('heading', { level: 2, name: 'Chave Secreta de Acesso' })).toBeTruthy();
    expect(screen.getByTestId('access-key').textContent).toBe(KEY);
    expect(screen.getByText(WARNING)).toBeTruthy();
  });

  it('keeps continue disabled until the key is confirmed as saved, then calls onConfirm once', async () => {
    const onConfirm = vi.fn();
    render(<AccessKeyNotice accessKey={KEY} onConfirm={onConfirm} />);

    expect(continueButton().hasAttribute('disabled')).toBe(true);

    await userEvent.click(screen.getByRole('checkbox', { name: 'Guardei minha chave' }));
    expect(continueButton().hasAttribute('disabled')).toBe(false);

    await userEvent.click(continueButton());
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it('copies the key and reports success', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    // Set after setup, which installs its own clipboard stub.
    setClipboard(writeText);
    render(<AccessKeyNotice accessKey={KEY} onConfirm={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Copiar chave' }));

    expect(writeText).toHaveBeenCalledWith(KEY);
    expect(await screen.findByText('Chave copiada')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Chave copiada');
  });

  it('tells the person to copy by hand when the clipboard write fails', async () => {
    const user = userEvent.setup();
    setClipboard(vi.fn().mockRejectedValue(new Error('denied')));
    render(<AccessKeyNotice accessKey={KEY} onConfirm={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Copiar chave' }));

    expect(await screen.findByText(COPY_FAILED)).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe(COPY_FAILED);
  });
});
