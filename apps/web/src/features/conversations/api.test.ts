import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ConversationList, MessagePage, MessageResponse } from '@residencia/contracts';

import { apiRequest } from '@/lib/api/client';

import { listConversations, listMessages, sendMessage } from './api';

vi.mock('@/lib/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/api/client')>();
  return { ...original, apiRequest: vi.fn() };
});

const apiRequestMock = vi.mocked(apiRequest);

beforeEach(() => {
  apiRequestMock.mockReset();
});

describe('conversations api', () => {
  it('listConversations reads the conversations of one ticket', async () => {
    await listConversations('t1');

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/tickets/t1/conversations',
        schema: ConversationList,
      }),
    );
  });

  it('listConversations encodes the ticket id in the path', async () => {
    await listConversations('a/b c');

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/api/tickets/a%2Fb%20c/conversations' }),
    );
  });

  it('listMessages sends no cursor or page size when the caller sets neither', async () => {
    await listMessages('c1');

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/conversations/c1/messages',
        query: { cursor: undefined, pageSize: undefined },
        schema: MessagePage,
      }),
    );
  });

  it('listMessages passes the cursor and page size through', async () => {
    await listMessages('c1', { cursor: 'abc', pageSize: 10 });

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/conversations/c1/messages',
        query: { cursor: 'abc', pageSize: 10 },
        schema: MessagePage,
      }),
    );
  });

  it('sendMessage posts the content as an idempotent request and reads the message', async () => {
    await sendMessage('c1', { content: 'Olá' });

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/conversations/c1/messages',
        method: 'POST',
        body: { content: 'Olá' },
        idempotent: true,
        schema: MessageResponse,
      }),
    );
  });
});
