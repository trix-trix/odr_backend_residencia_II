// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MediaStep } from './media-step';

const photo = () => new File(['x'], 'foto.png', { type: 'image/png' });
const video = () => new File(['x'], 'video.mp4', { type: 'video/mp4' });
const tooLarge = () =>
  new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'grande.pdf', { type: 'application/pdf' });

function renderStep(files: File[] = []) {
  const onChange = vi.fn();
  render(<MediaStep files={files} onChange={onChange} />);
  return { onChange, input: screen.getByLabelText('Escolher arquivos') as HTMLInputElement };
}

afterEach(cleanup);

describe('MediaStep', () => {
  it('shows the heading and an empty counter', () => {
    renderStep();

    expect(screen.getByRole('heading', { level: 2, name: 'Anexar mídia' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('0 de 20 arquivos anexados');
  });

  it('adds a selected file through onChange', async () => {
    const user = userEvent.setup({ applyAccept: false });
    const { onChange, input } = renderStep();
    const file = photo();

    await user.upload(input, file);

    expect(onChange).toHaveBeenCalledWith([file]);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('refuses an unsupported type without calling onChange and says why', async () => {
    const user = userEvent.setup({ applyAccept: false });
    const { onChange, input } = renderStep();

    await user.upload(input, video());

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain(
      'video.mp4: Esse formato de arquivo não é aceito. Formatos permitidos: JPEG, PNG, WebP e PDF.',
    );
  });

  it('refuses a file over 10 MB and says why', async () => {
    const user = userEvent.setup({ applyAccept: false });
    const { onChange, input } = renderStep();

    await user.upload(input, tooLarge());

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain(
      'grande.pdf: O arquivo passa do limite de 10 MB. Reduza o tamanho ou envie outro arquivo.',
    );
  });

  it('keeps the valid file of a mixed selection and reports only the invalid one', async () => {
    const user = userEvent.setup({ applyAccept: false });
    const { onChange, input } = renderStep();
    const file = photo();

    await user.upload(input, [file, video()]);

    expect(onChange).toHaveBeenCalledWith([file]);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('video.mp4:');
    expect(alert.textContent).not.toContain('foto.png');
  });

  it('lists an attached file with its size and removes it on request', async () => {
    const user = userEvent.setup();
    const { onChange } = renderStep([photo()]);

    expect(screen.getByText('foto.png')).toBeTruthy();
    expect(screen.getByText('1 B')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Remover foto.png' }));

    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('refuses a file once 20 are attached', async () => {
    const user = userEvent.setup({ applyAccept: false });
    const full = Array.from({ length: 20 }, () => photo());
    const { onChange, input } = renderStep(full);

    await user.upload(input, photo());

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain(
      'foto.png: Você pode anexar até 20 arquivos. Remova um para adicionar outro.',
    );
  });

  it('shows the count when one file is attached', () => {
    renderStep([photo()]);

    expect(screen.getByRole('status').textContent).toBe('1 de 20 arquivos anexados');
  });
});
