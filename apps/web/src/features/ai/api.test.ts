import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AiStatusResponse,
  ComplaintAssistResponse,
  TicketAiReplyDraftResponse,
  TicketAiSummaryResponse,
} from '@residencia/contracts';

import { apiRequest } from '@/lib/api/client';

import {
  getAiStatus,
  requestComplaintAssist,
  requestReplyDraft,
  requestTicketSummary,
} from './api';

vi.mock('@/lib/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/api/client')>();
  return { ...original, apiRequest: vi.fn() };
});

const apiRequestMock = vi.mocked(apiRequest);

function sentOptions() {
  return apiRequestMock.mock.calls[0]?.[0] as {
    path: string;
    method?: string;
    body?: unknown;
    schema?: unknown;
  };
}

beforeEach(() => {
  apiRequestMock.mockReset();
});

describe('ai api', () => {
  it('reads the status with a GET', async () => {
    await getAiStatus();
    expect(sentOptions()).toMatchObject({ path: '/api/ai/status', schema: AiStatusResponse });
    expect(sentOptions().method).toBeUndefined();
  });

  it('posts the problem and request for complaint assistance', async () => {
    await requestComplaintAssist({ problem: 'Cobrado duas vezes', request: 'Estorno' });
    expect(sentOptions()).toMatchObject({
      path: '/api/ai/complaint-assist',
      method: 'POST',
      body: { problem: 'Cobrado duas vezes', request: 'Estorno' },
      schema: ComplaintAssistResponse,
    });
  });

  it('posts for a chamado summary, encoding the id', async () => {
    await requestTicketSummary('a/b');
    expect(sentOptions()).toMatchObject({
      path: '/api/tickets/a%2Fb/ai/summary',
      method: 'POST',
      schema: TicketAiSummaryResponse,
    });
  });

  it('posts the tone for a reply draft', async () => {
    await requestReplyDraft('t1', 'FORMAL');
    expect(sentOptions()).toMatchObject({
      path: '/api/tickets/t1/ai/reply-draft',
      method: 'POST',
      body: { tone: 'FORMAL' },
      schema: TicketAiReplyDraftResponse,
    });
  });
});
