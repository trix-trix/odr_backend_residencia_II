// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CancelRegistrationDialog } from './cancel-registration-dialog';

type Props = ComponentProps<typeof CancelRegistrationDialog>;

const LOGGED_IN_TEXT = 'Seu rascunho será salvo e você poderá retomá-lo depois.';
const ANONYMOUS_TEXT =
  'Como você está sem login, o que você escreveu será descartado e não poderá ser recuperado.';

function renderDialog(overrides: Partial<Props> = {}) {
  const onConfirm = vi.fn();
  const onKeepEditing = vi.fn();
  render(
    <CancelRegistrationDialog
      open
      anonymous={false}
      onConfirm={onConfirm}
      onKeepEditing={onKeepEditing}
      {...overrides}
    />,
  );
  return { onConfirm, onKeepEditing };
}

afterEach(cleanup);

describe('CancelRegistrationDialog', () => {
  it('shows nothing while closed', () => {
    render(
      <CancelRegistrationDialog
        open={false}
        anonymous={false}
        onConfirm={vi.fn()}
        onKeepEditing={vi.fn()}
      />,
    );

    expect(screen.queryByText('Cancelar o registro?')).toBeNull();
  });

  it('tells a logged-in user that the draft is kept', async () => {
    renderDialog({ anonymous: false });

    expect(await screen.findByText(LOGGED_IN_TEXT)).toBeTruthy();
    expect(screen.queryByText(ANONYMOUS_TEXT)).toBeNull();
  });

  it('tells an anonymous user that the data is discarded', async () => {
    renderDialog({ anonymous: true });

    expect(await screen.findByText(ANONYMOUS_TEXT)).toBeTruthy();
    expect(screen.queryByText(LOGGED_IN_TEXT)).toBeNull();
  });

  it('calls onConfirm once when "Cancelar registro" is clicked', async () => {
    const { onConfirm, onKeepEditing } = renderDialog();

    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar registro' }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onKeepEditing).not.toHaveBeenCalled();
  });

  it('calls onKeepEditing when "Continuar editando" is clicked', async () => {
    const { onConfirm, onKeepEditing } = renderDialog();

    await userEvent.click(await screen.findByRole('button', { name: 'Continuar editando' }));

    expect(onKeepEditing).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('shows "Cancelando…" and disables the confirm button while busy', async () => {
    renderDialog({ busy: true });

    const button = (await screen.findByRole('button', {
      name: 'Cancelando…',
    })) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });

  it('calls onKeepEditing when Esc is pressed', async () => {
    const user = userEvent.setup();
    const { onKeepEditing, onConfirm } = renderDialog();
    await screen.findByRole('dialog');

    await user.keyboard('{Escape}');

    expect(onKeepEditing).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
