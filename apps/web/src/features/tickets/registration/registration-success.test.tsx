// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RegistrationSuccess } from './registration-success';
import type { UploadItem } from './uploads';

type Props = ComponentProps<typeof RegistrationSuccess>;

const photo = new File(['x'], 'foto.png', { type: 'image/png' });

function renderSuccess(overrides: Partial<Props> = {}) {
  const props = {
    trackingCode: 'ABCD-1234-WXYZ',
    notice: 'Guarde este código.',
    anonymous: false,
    uploads: [] as readonly UploadItem[],
    onRetryUpload: vi.fn(),
    onViewTicket: vi.fn(),
    onRegisterAnother: vi.fn(),
    ...overrides,
  };
  render(<RegistrationSuccess {...props} />);
  return props;
}

function stubClipboard(writeText: ReturnType<typeof vi.fn> | undefined) {
  Object.defineProperty(navigator, 'clipboard', {
    value: writeText === undefined ? undefined : { writeText },
    configurable: true,
  });
}

afterEach(() => {
  cleanup();
  stubClipboard(undefined);
});

describe('RegistrationSuccess', () => {
  it('shows the heading, the tracking code and the notice', () => {
    renderSuccess();

    expect(screen.getByRole('heading', { level: 1, name: 'Reclamação registrada' })).toBeTruthy();
    expect(screen.getByTestId('tracking-code').textContent).toBe('ABCD-1234-WXYZ');
    expect(screen.getByText('Código de acompanhamento (Protocolo do Chamado)')).toBeTruthy();
    expect(screen.getByText('Guarde este código.')).toBeTruthy();
  });

  it('highlights the single code, hides Register Another, and warns anonymous consumers to keep it', () => {
    renderSuccess({ anonymous: true });

    expect(screen.getByText('Código único de acesso e acompanhamento')).toBeTruthy();
    expect(screen.getByText('Guarde este código em local seguro')).toBeTruthy();
    expect(
      screen.getByText(
        'Cada acesso anônimo permite apenas uma reclamação. Use este código em "Informar código de acesso" para retornar.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/Minhas reclamações/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Registrar outra reclamação' })).toBeNull();
  });

  it('points an identified person to Minhas reclamações', () => {
    renderSuccess({ anonymous: false });

    expect(
      screen.getByText(
        'Este código identifica o protocolo da sua reclamação. Você também encontra o caso em Minhas reclamações.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/Informar código de acesso/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Registrar outra reclamação' })).toBeTruthy();
  });

  it('moves focus to the heading when it mounts', () => {
    renderSuccess();

    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: 'Reclamação registrada' }),
    );
  });

  it('copies the code and confirms', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubClipboard(writeText);
    renderSuccess();

    fireEvent.click(screen.getByRole('button', { name: 'Copiar código' }));

    expect(await screen.findByText('Código copiado')).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith('ABCD-1234-WXYZ');
  });

  it('says how to copy by hand when writing to the clipboard fails', async () => {
    stubClipboard(vi.fn().mockRejectedValue(new Error('negado')));
    renderSuccess();

    fireEvent.click(screen.getByRole('button', { name: 'Copiar código' }));

    expect(
      await screen.findByText('Não foi possível copiar. Selecione o código e copie manualmente.'),
    ).toBeTruthy();
  });

  it('says how to copy by hand when the clipboard API is missing', async () => {
    stubClipboard(undefined);
    renderSuccess();

    fireEvent.click(screen.getByRole('button', { name: 'Copiar código' }));

    expect(
      await screen.findByText('Não foi possível copiar. Selecione o código e copie manualmente.'),
    ).toBeTruthy();
  });

  it('shows no attachments section without attachments', () => {
    renderSuccess({ uploads: [] });

    expect(screen.queryByText('Anexos')).toBeNull();
  });

  it('shows a finished attachment as sent', () => {
    renderSuccess({ uploads: [{ file: photo, status: 'done', error: null }] });

    expect(screen.getByText('Anexos')).toBeTruthy();
    expect(screen.getByText('foto.png')).toBeTruthy();
    expect(screen.getByText('Enviado')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows a failed attachment with its error, an alert and a retry button', async () => {
    const onRetryUpload = vi.fn();
    renderSuccess({
      uploads: [
        {
          file: photo,
          status: 'error',
          error: 'O arquivo passa do limite de 10 MB. Reduza o tamanho ou envie outro arquivo.',
        },
      ],
      onRetryUpload,
    });

    expect(
      screen.getByText(
        'O arquivo passa do limite de 10 MB. Reduza o tamanho ou envie outro arquivo.',
      ),
    ).toBeTruthy();
    const alert = screen.getByRole('alert');
    expect(
      within(alert).getByText(
        'Sua reclamação foi registrada, mas alguns anexos não foram enviados. Você pode reenviá-los.',
      ),
    ).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Reenviar foto.png' }));

    expect(onRetryUpload).toHaveBeenCalledWith(0);
  });

  it('shows an upload in progress as sending', () => {
    renderSuccess({ uploads: [{ file: photo, status: 'uploading', error: null }] });

    expect(screen.getByText('Enviando…')).toBeTruthy();
  });

  it('calls onViewTicket and onRegisterAnother from their buttons', async () => {
    const props = renderSuccess();

    await userEvent.click(screen.getByRole('button', { name: 'Ver minha reclamação' }));
    await userEvent.click(screen.getByRole('button', { name: 'Registrar outra reclamação' }));

    expect(props.onViewTicket).toHaveBeenCalledTimes(1);
    expect(props.onRegisterAnother).toHaveBeenCalledTimes(1);
  });
});
