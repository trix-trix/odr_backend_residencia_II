import { randomUUID } from 'node:crypto';

import { httpErrors } from '@fastify/sensible';
import {
  AI_OFFICIAL_BASE_URLS,
  type AdminAiSettingsResponse,
  type UpdateAiSettingsRequest,
} from '@residencia/contracts';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';

import { type AiClient, createAiClient, disabledAiClient } from '../../ai';
import { customEndpointProblem, guardedFetch } from '../../ai/endpoint-guard';
import { mockAiClient } from '../../ai/mock';
import { type Executor, withCompany } from '../../db';
import { type CompanyAiSettings, companyAiSettings } from '../../db/schema';
import { assertExpectedVersion, versionConflict } from '../../lib/expected-version';
import { open, seal } from '../../lib/secret-box';
import type { Account } from '../auth/account';
import { recordAuditEvent } from '../reports/audit';

// Each company brings its own provider and key. Without settings of its own a company gets the
// installation's fallback: nothing, or the local mock in development.

export async function readAiSettings(tx: Executor): Promise<CompanyAiSettings | undefined> {
  const [row] = await tx.select().from(companyAiSettings).limit(1);
  return row;
}

export function aiSettingsResponse(
  row: CompanyAiSettings | undefined,
  keyStorageAvailable: boolean,
): AdminAiSettingsResponse {
  return {
    enabled: row?.enabled ?? false,
    provider: row?.provider ?? null,
    model: row?.model ?? null,
    customBaseUrl: row?.customBaseUrl ?? null,
    keyConfigured: row?.apiKeyCiphertext != null,
    keyHint: row?.apiKeyHint ?? null,
    keyStorageAvailable,
    version: row?.version ?? null,
  };
}

const keyField = (message: string) =>
  httpErrors.createError(400, message, { fieldErrors: { apiKey: message } });

/**
 * Replaces the company's settings. A new key is sealed to the company; omitted, the stored one is
 * kept, unless there is none or the provider changed (a key belongs to one provider).
 */
export async function saveAiSettings(
  tx: Executor,
  companyId: string,
  account: Account,
  body: UpdateAiSettingsRequest,
  secretsKey: Buffer | undefined,
  now: Date,
): Promise<CompanyAiSettings> {
  if (body.customBaseUrl !== null) {
    const problem = customEndpointProblem(body.customBaseUrl);
    if (problem) {
      throw httpErrors.createError(400, problem, { fieldErrors: { customBaseUrl: problem } });
    }
  }
  const current = await readAiSettings(tx);
  assertExpectedVersion(
    body.version,
    current?.version ?? null,
    'AI settings changed; reload and try again',
  );

  const customBaseUrl = body.customBaseUrl;
  let baseUrl = customBaseUrl;
  if (baseUrl !== null) {
    let end = baseUrl.length;
    while (end > 0 && baseUrl[end - 1] === '/') end -= 1;
    baseUrl = baseUrl.slice(0, end);
  }
  // The stored key goes wherever the settings point, so it is kept only while both the provider
  // and the endpoint stay the same: otherwise an administrator could send another's key to a host
  // of their choosing without ever having known it.
  const destinationChanged =
    current !== undefined &&
    (current.provider !== body.provider || current.customBaseUrl !== baseUrl);
  let ciphertext = current?.apiKeyCiphertext ?? null;
  let hint = current?.apiKeyHint ?? null;
  if (body.apiKey !== undefined) {
    if (!secretsKey) {
      throw httpErrors.conflict(
        'This installation cannot store AI keys (AI_SECRETS_KEY is not set)',
      );
    }
    ciphertext = seal(secretsKey, body.apiKey, companyId);
    hint = body.apiKey.slice(-4);
  } else if (destinationChanged && ciphertext !== null) {
    throw keyField('Enter the key again for the new provider or endpoint');
  }
  if (body.enabled && ciphertext === null) throw keyField('Enter the API key');

  const values = {
    enabled: body.enabled,
    provider: body.provider,
    model: body.model,
    customBaseUrl: baseUrl,
    apiKeyCiphertext: ciphertext,
    apiKeyHint: hint,
    updatedAt: now,
  };
  let saved: CompanyAiSettings | undefined;
  if (current) {
    [saved] = await tx
      .update(companyAiSettings)
      .set({ ...values, version: current.version + 1 })
      .where(
        and(eq(companyAiSettings.id, current.id), eq(companyAiSettings.version, current.version)),
      )
      .returning();
    if (!saved) throw versionConflict('AI settings changed; reload and try again');
  } else {
    [saved] = await tx
      .insert(companyAiSettings)
      .values({ id: randomUUID(), version: 0, companyId, createdAt: now, ...values })
      .onConflictDoNothing({ target: companyAiSettings.companyId })
      .returning();
    if (!saved) throw versionConflict('AI settings changed; reload and try again');
  }
  // Never the key, nor its hint: only what changed in kind.
  await recordAuditEvent(tx, companyId, {
    employeeId: account.id,
    action: 'AI_SETTINGS_UPDATED',
    targetType: 'company_ai_settings',
    targetId: saved.id,
    metadata: {
      enabled: saved.enabled,
      provider: saved.provider,
      model: saved.model,
      customEndpoint: saved.customBaseUrl !== null,
      keyReplaced: body.apiKey !== undefined,
      destinationChanged,
    },
  });
  return saved;
}

/** Deletes the settings and the stored key with them; the company falls back to the default. */
export async function deleteAiSettings(
  tx: Executor,
  companyId: string,
  account: Account,
): Promise<void> {
  const deleted = await tx.delete(companyAiSettings).returning({ id: companyAiSettings.id });
  const [row] = deleted;
  if (!row) return;
  await recordAuditEvent(tx, companyId, {
    employeeId: account.id,
    action: 'AI_SETTINGS_UPDATED',
    targetType: 'company_ai_settings',
    targetId: row.id,
    metadata: { removed: true },
  });
}

export interface AiResolution {
  /** Replaces every company's client; tests pass fakes. */
  override?: AiClient;
  /** Replaces `fetch` for company providers, custom endpoints included; tests pass fakes. */
  fetch?: typeof fetch;
}

/**
 * The client for one company: its own provider when enabled with a readable key, otherwise the
 * installation's fallback. A key that no longer opens (AI_SECRETS_KEY changed) counts as no key.
 */
export async function aiClientFor(
  app: Pick<FastifyInstance, 'db' | 'config' | 'log'>,
  companyId: string,
  resolution: AiResolution,
): Promise<AiClient> {
  if (resolution.override) return resolution.override;
  const row = await withCompany(app.db, companyId, readAiSettings);
  const { secretsKey, timeoutMs, fallback } = app.config.ai;
  if (row?.enabled && row.apiKeyCiphertext && secretsKey) {
    const apiKey = open(secretsKey, row.apiKeyCiphertext, companyId);
    if (apiKey !== null) {
      const custom = row.customBaseUrl !== null;
      return createAiClient(
        {
          provider: row.provider,
          apiKey,
          model: row.model,
          baseUrl: row.customBaseUrl ?? AI_OFFICIAL_BASE_URLS[row.provider],
          timeoutMs,
        },
        resolution.fetch ?? (custom ? guardedFetch : fetch),
      );
    }
    app.log.warn({ ai: { reason: 'key_unreadable' } }, 'A stored AI key could not be opened');
    return disabledAiClient();
  }
  if (row?.enabled === false) return disabledAiClient();
  return fallback === 'mock' ? mockAiClient() : disabledAiClient();
}
