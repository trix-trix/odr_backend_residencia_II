import { httpErrors } from '@fastify/sensible';
import {
  ComplaintAssistResponse,
  TicketAiReplyDraftResponse,
  TicketAiSummaryResponse,
} from '@residencia/contracts';
import type { z } from 'zod';

import { mockAiClient } from './mock';
import { AiProviderError, remoteAiClient, transportFor } from './providers';
import type { AiCategory, AiClient, AiClientConfig } from './types';

export type {
  AiCategory,
  AiClient,
  AiClientConfig,
  ComplaintAssistInput,
  ProviderConfig,
  TicketContext,
} from './types';

/** 503 with its message kept: the error plugin hides other 5xx bodies, but this one is ours. */
export const aiUnavailable = () =>
  httpErrors.createError(503, 'AI assistance is unavailable', { expose: true });

export function disabledAiClient(): AiClient {
  const refuse = () => Promise.reject(aiUnavailable());
  return {
    provider: 'disabled',
    enabled: false,
    complaintAssist: refuse,
    summarize: refuse,
    replyDraft: refuse,
  };
}

/** The client the configuration names; `fetch` is replaceable for tests. */
export function createAiClient(config: AiClientConfig, fetchFn: typeof fetch = fetch): AiClient {
  switch (config.provider) {
    case 'disabled':
      return disabledAiClient();
    case 'mock':
      return mockAiClient();
    case 'gemini':
    case 'openai':
    case 'anthropic':
      return remoteAiClient(config.provider, transportFor(config, fetchFn));
  }
}

/** A suggestion may only name one of the categories it was offered, with that category's name. */
export function withKnownCategory(
  result: ComplaintAssistResponse,
  categories: readonly AiCategory[],
): ComplaintAssistResponse {
  const match = categories.find((category) => category.id === result.suggestedCategoryId);
  return {
    ...result,
    suggestedCategoryId: match?.id ?? null,
    suggestedCategoryName: match?.name ?? null,
  };
}

export interface AiFailureLog {
  provider: string;
  reason: string;
  status?: number;
}

/**
 * Every client the routes use: any failure (upstream status, timeout, network, unexpected output)
 * becomes the same 503, results are checked against the contracts, and a suggested category the
 * company does not offer is dropped. Logs carry the reason only, never prompt or response text.
 */
export function guardAiClient(client: AiClient, log: (failure: AiFailureLog) => void): AiClient {
  async function guarded<T>(call: () => Promise<unknown>, schema: z.ZodType<T>): Promise<T> {
    let result: unknown;
    try {
      result = await call();
    } catch (error) {
      if ((error as { statusCode?: unknown }).statusCode === 503) throw error;
      log(
        error instanceof AiProviderError
          ? { provider: client.provider, reason: error.reason, status: error.status }
          : { provider: client.provider, reason: error instanceof Error ? error.name : 'unknown' },
      );
      throw aiUnavailable();
    }
    const parsed = schema.safeParse(result);
    if (!parsed.success) {
      log({ provider: client.provider, reason: 'invalid_output' });
      throw aiUnavailable();
    }
    return parsed.data;
  }

  return {
    provider: client.provider,
    enabled: client.enabled,
    // The category is checked before the contract, so an invented id is dropped, not a failure.
    complaintAssist: (input) =>
      guarded(
        async () => withKnownCategory(await client.complaintAssist(input), input.categories),
        ComplaintAssistResponse,
      ),
    summarize: (context) => guarded(() => client.summarize(context), TicketAiSummaryResponse),
    replyDraft: (context, tone) =>
      guarded(() => client.replyDraft(context, tone), TicketAiReplyDraftResponse),
  };
}
