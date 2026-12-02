// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AttachmentResponse, MessageResponse } from '@residencia/contracts';

import { uploadMessageAttachment } from '@/features/attachments/api';
import { sendMessage } from '@/features/conversations/api';

import { MessageComposer } from './message-composer';

vi.mock('@/features/conversations/api', () => ({ sendMessage: vi.fn() }));
vi.mock('@/features/attachments/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/attachments/api')>()),
  uploadMessageAttachment: vi.fn(),
}));

const CONVERSATION_ID = '8e7f3b66-1a5c-4b4d-8fc6-7cae5d3a2b65';
const MESSAGE_ID = '7d6e2a55-0f4b-4a3c-9eb5-6b9d4c2f1a54';

const message: MessageResponse = {
  id: MESSAGE_ID,
  conversationId: CONVERSATION_ID,
  author: { kind: 'CONSUMER', id: null, name: null },
  content: 'Olá',
  attachments: [],
  sentAt: new Date(2026, 9, 5, 14, 30).toISOString(),
};

const photo = () => new File(['x'], 'foto.png', { type: 'image/png' });
const proof = () => new File(['y'], 'comprovante.pdf', { type: 'application/pdf' });
const video = () => new File(['x'], 'video.mp4', { type: 'video/mp4' });

const send = vi.mocked(sendMessage);
const upload = vi.mocked(uploadMessageAttachment);

function renderComposer(
  props: { closed?: boolean; onSent?: () => void; dropzone?: boolean; submitLabel?: string } = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <MessageComposer conversationId={CONVERSATION_ID} {...props} />
    </QueryClientProvider>,
  );
  // applyAccept off so a refused type reaches the component and its own check runs.
  return { user: userEvent.setup({ applyAccept: false }), onSent: props.onSent };
}

function textbox() {
  return screen.getByLabelText('Mensagem') as HTMLTextAreaElement;
}

async function attach(user: ReturnType<typeof userEvent.setup>, files: File | File[]) {
  const actions = screen.getByRole('button', { name: 'Ações da mensagem' });
  actions.focus();
  await user.keyboard('{Enter}');
  await user.upload(await screen.findByLabelText('Anexar arquivos'), files);
  await user.keyboard('{Escape}');
}

beforeEach(() => {
  send.mockReset();
  upload.mockReset();
  send.mockResolvedValue(message);
  upload.mockResolvedValue({} as AttachmentResponse);
});

afterEach(cleanup);

describe('MessageComposer', () => {
  it('asks for text and sends nothing when the message is blank', async () => {
    const { user } = renderComposer();

    await user.type(textbox(), '   ');
    await user.click(screen.getByRole('button', { name: 'Enviar' }));

    expect(screen.getByRole('alert').textContent).toBe('Escreva uma mensagem.');
    expect(send).not.toHaveBeenCalled();
  });

  it('sends the text to the conversation and clears the box', async () => {
    const { user } = renderComposer();

    await user.type(textbox(), 'Olá');
    await user.click(screen.getByRole('button', { name: 'Enviar' }));

    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect(send.mock.calls[0]?.slice(0, 2)).toEqual([CONVERSATION_ID, { content: 'Olá' }]);
    await waitFor(() => expect(textbox().value).toBe(''));
    expect((await screen.findByRole('status')).textContent).toBe('Mensagem enviada.');
  });

  it('calls the success callback only after the message request resolves', async () => {
    const { user, onSent } = renderComposer({
      onSent: vi.fn(),
      submitLabel: 'Enviar resposta',
    });

    await user.type(textbox(), 'Resposta confirmada');
    await user.click(screen.getByRole('button', { name: 'Enviar resposta' }));

    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect(onSent).toHaveBeenCalledTimes(1);
  });

  it('clears the sent draft in an editor opened before the original request finishes', async () => {
    const client = new QueryClient();
    let finish!: (value: MessageResponse) => void;
    send.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const user = userEvent.setup();
    const editor = (screenName: string) => (
      <QueryClientProvider client={client}>
        <MessageComposer
          key={screenName}
          fieldLabel={screenName}
          accountId="staff"
          conversationId={CONVERSATION_ID}
        />
      </QueryClientProvider>
    );
    const { rerender } = render(editor('Responder'));
    await user.type(screen.getByRole('textbox', { name: 'Responder' }), 'Primeira mensagem');
    await user.click(screen.getByRole('button', { name: 'Enviar' }));
    rerender(editor('Detalhes'));
    const details = screen.getByRole('textbox', { name: 'Detalhes' });
    expect(details).toHaveProperty('value', 'Primeira mensagem');

    await act(async () => finish(message));

    expect(details).toHaveProperty('value', '');
    rerender(editor('Responder'));
    expect(screen.getByRole('textbox', { name: 'Responder' })).toHaveProperty('value', '');
  });

  it.each(['success', 'failure'])(
    'synchronizes editors and preserves later edits on send %s',
    async (result) => {
      const user = userEvent.setup();
      let finish!: () => void;
      send.mockReturnValueOnce(
        new Promise((resolve, reject) => {
          finish = () => (result === 'success' ? resolve(message) : reject(new Error('Falhou')));
        }),
      );
      render(
        <QueryClientProvider client={new QueryClient()}>
          <MessageComposer
            accountId="staff"
            conversationId={CONVERSATION_ID}
            fieldLabel="Resposta"
            submitLabel="Enviar resposta"
          />
          <MessageComposer
            accountId="staff"
            conversationId={CONVERSATION_ID}
            fieldLabel="Detalhes"
          />
          <MessageComposer
            accountId="staff"
            conversationId="other-conversation"
            fieldLabel="Mediação"
          />
        </QueryClientProvider>,
      );

      const reply = screen.getByRole('textbox', { name: 'Resposta' });
      const details = screen.getByRole('textbox', { name: 'Detalhes' });
      const mediation = screen.getByRole('textbox', { name: 'Mediação' });
      await user.type(reply, 'Olá');
      expect(details).toHaveProperty('value', 'Olá');
      await user.click(screen.getByRole('button', { name: 'Enviar resposta' }));
      await user.clear(details);
      await user.type(details, 'Olá');
      await user.type(mediation, 'Outro rascunho');
      await act(async () => finish());

      expect(reply).toHaveProperty('value', 'Olá');
      expect(details).toHaveProperty('value', 'Olá');
      expect(mediation).toHaveProperty('value', 'Outro rascunho');
      if (result === 'failure') {
        expect(screen.getByRole('alert').textContent).toContain('O texto continua aqui');
      }
    },
  );

  it('uploads the attachment only after the message has been sent', async () => {
    const { user } = renderComposer();
    const file = photo();

    await attach(user, file);
    await user.type(textbox(), 'Olá');
    await user.click(screen.getByRole('button', { name: 'Enviar' }));

    await waitFor(() => expect(upload).toHaveBeenCalledTimes(1));
    expect(upload.mock.calls[0]?.slice(0, 2)).toEqual([MESSAGE_ID, file]);
    expect(send.mock.invocationCallOrder[0]).toBeLessThan(upload.mock.invocationCallOrder[0] ?? 0);
    expect((await screen.findByRole('status')).textContent).toBe('Mensagem e anexos enviados.');
  });

  it('reports a failed attachment and retries only that file', async () => {
    const { user, onSent } = renderComposer({ onSent: vi.fn() });
    const first = photo();
    const second = proof();
    upload
      .mockResolvedValueOnce({} as AttachmentResponse)
      .mockRejectedValueOnce(new Error('falhou'));

    await attach(user, [first, second]);
    await user.type(textbox(), 'Olá');
    await user.click(screen.getByRole('button', { name: 'Enviar' }));

    expect(
      await screen.findByText('A mensagem foi enviada, mas 1 anexo(s) não subiram.'),
    ).toBeTruthy();
    expect(upload).toHaveBeenCalledTimes(2);
    expect(onSent).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    await waitFor(() => expect(upload).toHaveBeenCalledTimes(3));
    expect(upload.mock.calls[2]?.slice(0, 2)).toEqual([MESSAGE_ID, second]);
    expect(send).toHaveBeenCalledTimes(1);
    expect(onSent).toHaveBeenCalledTimes(1);
    expect((await screen.findByRole('status')).textContent).toBe('Anexos enviados.');
  });

  it('keeps the text and the files when the message itself fails', async () => {
    const { user } = renderComposer();
    send.mockRejectedValueOnce(new Error('x'));

    await attach(user, photo());
    await user.type(textbox(), 'Olá');
    await user.click(screen.getByRole('button', { name: 'Enviar' }));

    expect(
      await screen.findByText(
        'Não foi possível enviar sua mensagem. O texto continua aqui; tente de novo.',
      ),
    ).toBeTruthy();
    expect(textbox().value).toBe('Olá');
    expect(screen.getByText('foto.png')).toBeTruthy();
    expect(upload).not.toHaveBeenCalled();
  });

  it('refuses an unsupported type and removes a chosen file on request', async () => {
    const { user } = renderComposer();

    await attach(user, video());
    expect(screen.getByText(/Esse formato de arquivo não é aceito/).textContent).toContain(
      'video.mp4:',
    );

    await attach(user, photo());
    expect(screen.getByText('foto.png')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Remover foto.png' }));

    expect(screen.queryByText('foto.png')).toBeNull();
  });

  it('shows only the closed notice when the conversation is closed', () => {
    renderComposer({ closed: true });

    expect(screen.getByText('Esta conversa foi encerrada.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Enviar' })).toBeNull();
    expect(screen.queryByLabelText('Mensagem')).toBeNull();
  });

  it('counts the characters of the message', async () => {
    const { user } = renderComposer();

    await user.type(textbox(), 'Olá');

    expect(screen.getByText('3 de 5000 caracteres')).toBeTruthy();
  });
});
