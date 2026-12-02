// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AttachmentResponse, MessageResponse } from '@residencia/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MessageList } from './message-list';

afterEach(cleanup);

const SENT_AT = new Date(2026, 9, 5, 14, 30).toISOString();

function buildMessage(overrides: Partial<MessageResponse> = {}): MessageResponse {
  return {
    id: '7d6e2a55-0f4b-4a3c-9eb5-6b9d4c2f1a54',
    conversationId: '8e7f3b66-1a5c-4b4d-8fc6-7cae5d3a2b65',
    author: { kind: 'CONSUMER', id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10', name: null },
    content: 'Bom dia, preciso de ajuda.',
    attachments: [],
    sentAt: SENT_AT,
    ...overrides,
  };
}

function buildAttachment(overrides: Partial<AttachmentResponse> = {}): AttachmentResponse {
  return {
    id: '6c5d1f44-9e3a-4f2b-8da4-5a8c3b1e0f43',
    ticketId: '4a3b9d22-7c1e-4d0f-8b82-3e6a1f9c8d21',
    messageId: '7d6e2a55-0f4b-4a3c-9eb5-6b9d4c2f1a54',
    status: 'READY',
    filename: 'foto.png',
    contentType: 'image/png',
    sizeBytes: 2048,
    sha256: null,
    uploadedByKind: 'CONSUMER',
    uploadedAt: SENT_AT,
    ...overrides,
  };
}

describe('MessageList', () => {
  it('shows the author, the text and the time of a message', () => {
    render(<MessageList messages={[buildMessage()]} viewerId={buildMessage().author.id} />);

    expect(screen.getByText('Você')).toBeTruthy();
    expect(screen.getByText('Bom dia, preciso de ajuda.')).toBeTruthy();
    expect(screen.getByText('05/10/2026')).toBeTruthy();
    expect(screen.getByText('14:30').getAttribute('aria-label')).toBe('05/10/2026 14:30');
  });

  it('shows the name of an author who has one', () => {
    render(
      <MessageList
        messages={[
          buildMessage({
            author: {
              kind: 'EMPLOYEE',
              id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
              name: 'Marina Lopes',
            },
          }),
        ]}
      />,
    );

    expect(screen.getByText('Marina Lopes')).toBeTruthy();
  });

  it('labels an employee without a name as the support team and the system as Sistema', () => {
    render(
      <MessageList
        messages={[
          buildMessage({
            id: 'a1b2c3d4-0000-4000-8000-000000000001',
            author: { kind: 'EMPLOYEE', id: null, name: null },
          }),
          buildMessage({
            id: 'a1b2c3d4-0000-4000-8000-000000000002',
            author: { kind: 'SYSTEM', id: null, name: null },
          }),
        ]}
      />,
    );

    expect(screen.getByText('Equipe de atendimento')).toBeTruthy();
    expect(screen.getByText('Sistema')).toBeTruthy();
  });

  it('aligns messages by the current viewer and identifies an anonymous consumer to staff', () => {
    render(
      <MessageList
        viewerId="staff-id"
        messages={[
          buildMessage({
            id: 'a1b2c3d4-0000-4000-8000-000000000003',
            author: { kind: 'EMPLOYEE', id: 'staff-id', name: null },
            content: 'Resposta da equipe',
          }),
          buildMessage({
            id: 'a1b2c3d4-0000-4000-8000-000000000005',
            author: { kind: 'EMPLOYEE', id: 'other-staff-id', name: null },
            content: 'Outra resposta da equipe',
          }),
          buildMessage({
            id: 'a1b2c3d4-0000-4000-8000-000000000004',
            author: { kind: 'CONSUMER', id: null, name: null },
            content: 'Mensagem do consumidor',
          }),
        ]}
      />,
    );

    const messages = within(screen.getByRole('list', { name: 'Mensagens' })).getAllByRole(
      'listitem',
    );
    expect(messages[0]?.getAttribute('data-direction')).toBe('sent');
    expect(messages[1]?.getAttribute('data-direction')).toBe('received');
    expect(messages[2]?.getAttribute('data-direction')).toBe('received');
    expect(screen.getByText('Consumidor (anônimo)')).toBeTruthy();
  });

  it('keeps the order it received the messages in', () => {
    render(
      <MessageList
        messages={[
          buildMessage({
            id: 'a1b2c3d4-0000-4000-8000-000000000006',
            content: 'Primeira',
            sentAt: new Date(2026, 9, 5, 16).toISOString(),
          }),
          buildMessage({
            id: 'a1b2c3d4-0000-4000-8000-000000000007',
            content: 'Segunda',
            sentAt: new Date(2026, 9, 5, 14).toISOString(),
          }),
        ]}
      />,
    );

    const items = within(screen.getByRole('list', { name: 'Mensagens' })).getAllByRole('listitem');
    expect(items[0].textContent).toContain('Primeira');
    expect(items[1].textContent).toContain('Segunda');
  });

  it('uses an internally scrollable message list and follows new messages only near the bottom', () => {
    const first = buildMessage({ id: 'first', content: 'Primeira' });
    const second = buildMessage({ id: 'second', content: 'Segunda' });
    const third = buildMessage({ id: 'third', content: 'Terceira' });
    const { rerender } = render(<MessageList messages={[first, second]} />);
    const list = screen.getByRole('list', { name: 'Mensagens' });

    expect(list.className).toContain('overflow-y-auto');
    expect(list.className).toContain('min-h-0');
    expect(list.className).toContain('flex-1');

    let scrollHeight = 120;
    Object.defineProperty(list, 'scrollHeight', { configurable: true, get: () => scrollHeight });
    Object.defineProperty(list, 'clientHeight', { configurable: true, value: 40 });
    list.scrollTop = 80;
    fireEvent.scroll(list);

    scrollHeight = 160;
    rerender(<MessageList messages={[first, second, third]} />);
    expect(list.scrollTop).toBe(120);

    list.scrollTop = 12;
    fireEvent.scroll(list);
    scrollHeight = 200;
    rerender(<MessageList messages={[first, second, third, buildMessage({ id: 'fourth' })]} />);
    expect(list.scrollTop).toBe(12);
  });

  it('preserves the visible position when older messages are prepended', () => {
    const second = buildMessage({ id: 'second', content: 'Segunda' });
    const third = buildMessage({ id: 'third', content: 'Terceira' });
    const { rerender } = render(<MessageList messages={[second, third]} />);
    const list = screen.getByRole('list', { name: 'Mensagens' });

    let scrollHeight = 120;
    Object.defineProperty(list, 'scrollHeight', { configurable: true, get: () => scrollHeight });
    Object.defineProperty(list, 'clientHeight', { configurable: true, value: 40 });
    rerender(<MessageList messages={[second, third]} />);
    list.scrollTop = 24;
    fireEvent.scroll(list);

    scrollHeight = 160;
    rerender(
      <MessageList
        messages={[buildMessage({ id: 'first', content: 'Primeira' }), second, third]}
      />,
    );

    expect(list.scrollTop).toBe(64);
  });

  it('anchors a historical message when an older page and a new message arrive together', () => {
    const first = buildMessage({ id: 'first', content: 'Já visível' });
    const { rerender } = render(<MessageList messages={[first]} />);
    const list = screen.getByRole('list', { name: 'Mensagens' });
    const bubble = screen.getByText('Já visível').closest('article');
    let offset = 20;
    Object.defineProperty(bubble, 'offsetTop', { get: () => offset });
    Object.defineProperty(list, 'scrollHeight', { value: 200 });
    Object.defineProperty(list, 'clientHeight', { value: 40 });
    rerender(<MessageList messages={[first]} />);
    list.scrollTop = 30;
    fireEvent.scroll(list);
    offset = 80;

    rerender(
      <MessageList
        messages={[buildMessage({ id: 'older' }), first, buildMessage({ id: 'newer' })]}
      />,
    );

    expect(list.scrollTop).toBe(90);
  });

  it('says there are no messages when the list is empty', () => {
    render(<MessageList messages={[]} />);

    expect(screen.getByText('Ainda não há mensagens nesta conversa.')).toBeTruthy();
  });

  it('marks the list as busy and hides the messages while loading', () => {
    const { container } = render(<MessageList messages={[buildMessage()]} loading />);

    expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(3);
    expect(screen.queryByRole('list', { name: 'Mensagens' })).toBeNull();
    expect(screen.queryByText('Bom dia, preciso de ajuda.')).toBeNull();
  });

  it('shows the error and retries when the user asks', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(<MessageList messages={[]} error="Falhou" onRetry={onRetry} />);

    expect(within(screen.getByRole('alert')).getByText('Falhou')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('shows the error without a retry button when there is no retry', () => {
    render(<MessageList messages={[]} error="Falhou" />);

    expect(screen.getByText('Falhou')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull();
  });

  it('offers the previous messages and loads them when clicked', async () => {
    const user = userEvent.setup();
    const onLoadMore = vi.fn();
    render(<MessageList messages={[buildMessage()]} hasMore onLoadMore={onLoadMore} />);

    await user.click(screen.getByRole('button', { name: 'Ver mensagens anteriores' }));

    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });

  it('disables the load button while the previous messages are loading', () => {
    render(<MessageList messages={[buildMessage()]} hasMore loadingMore onLoadMore={() => {}} />);

    const button = screen.getByRole('button', { name: 'Carregando…' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });

  it('shows no load button when there are no earlier messages', () => {
    render(<MessageList messages={[buildMessage()]} />);

    expect(screen.queryByRole('button', { name: 'Ver mensagens anteriores' })).toBeNull();
  });

  it('keeps all attachments under their own message across a long conversation', () => {
    const content = 'protocolo'.repeat(400);
    const messages = Array.from({ length: 80 }, (_, index) =>
      buildMessage({ id: String(index), content: `Mensagem ${index}` }),
    );
    const target = buildMessage({
      id: 'with-attachments',
      content,
      attachments: [
        buildAttachment({ messageId: 'with-attachments' }),
        buildAttachment({
          id: 'pdf',
          messageId: 'with-attachments',
          contentType: 'application/pdf',
          filename: 'documento.pdf',
        }),
      ],
    });
    render(<MessageList messages={[...messages, target]} viewerId={target.author.id} />);

    const feed = screen.getByRole('list', { name: 'Mensagens' });
    expect(feed.children).toHaveLength(81);
    const bubble = within(screen.getByText(content).closest('article')!);
    expect(bubble.getByRole('list', { name: 'Anexos da mensagem' })).toBeTruthy();
    expect(bubble.getByRole('link', { name: 'Baixar foto.png' })).toBeTruthy();
    expect(bubble.getByRole('link', { name: 'Baixar documento.pdf' })).toBeTruthy();
    expect(within(feed).getAllByRole('link')).toHaveLength(2);
  });

  it('links a ready attachment to its content with its name and size', () => {
    render(<MessageList messages={[buildMessage({ attachments: [buildAttachment()] })]} />);

    expect(screen.getByText('foto.png')).toBeTruthy();
    expect(screen.getByText('2,0 KB')).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Baixar foto.png' });
    expect(link.getAttribute('href')).toBe(
      '/api/attachments/6c5d1f44-9e3a-4f2b-8da4-5a8c3b1e0f43/content',
    );
    expect(link.getAttribute('target')).toBe('_blank');
  });

  it('shows a pending attachment as unfinished without a link', () => {
    render(
      <MessageList
        messages={[buildMessage({ attachments: [buildAttachment({ status: 'PENDING' })] })]}
      />,
    );

    expect(screen.getByText('Envio não concluído')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('renders the content as text, never as HTML', () => {
    const { container } = render(
      <MessageList messages={[buildMessage({ content: '<b>x</b>' })]} />,
    );

    expect(screen.getByText('<b>x</b>')).toBeTruthy();
    expect(container.querySelector('b')).toBeNull();
  });
});
