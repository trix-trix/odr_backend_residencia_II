import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

import { httpErrors } from '@fastify/sensible';
import type { AgreementParty, ExternalSignatureStatus, SignatureProvider } from '@residencia/contracts';

export interface SignatureConfig {
  provider: SignatureProvider;
  apiBaseUrl?: string;
  apiKey?: string;
  webhookSecret?: string;
  timeoutMs: number;
}

export interface CreateEnvelopeInput {
  agreementId: string;
  ticketTrackingCode: string;
  companyName: string;
  terms: string;
  termsHash: string;
  acceptanceDeadlineAt: Date;
}

export interface EnvelopeResult {
  externalEnvelopeId: string;
  externalSigningUrl: string;
  externalStatus: ExternalSignatureStatus;
}

export interface SignatureProviderClient {
  readonly provider: SignatureProvider;
  readonly externalEnabled: boolean;
  createEnvelope(input: CreateEnvelopeInput): Promise<EnvelopeResult>;
  verifyWebhook(signatureHeader: string | undefined, rawBody: string): boolean;
}

/** Masks a CPF, CNPJ or generic identifier for LGPD-safe display in API responses and PDFs. */
export function maskDocument(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 11) {
    return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
  }
  if (digits.length === 14) {
    return `**.${digits.slice(2, 5)}.${digits.slice(5, 8)}/****-**`;
  }
  const trimmed = raw.trim();
  if (trimmed.length <= 4) return '****';
  return `${trimmed.slice(0, 2)}***${trimmed.slice(-2)}`;
}

/** Canonical SHA-256 hash of a signer document (digits-only when numeric, trimmed lowercase otherwise). */
export function hashDocument(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  const normalized = digits.length >= 4 ? digits : raw.trim().toLowerCase();
  return createHash('sha256').update(normalized, 'utf8').digest('hex');
}

export interface SignatureHashPayload {
  agreementId: string;
  termsHash: string;
  party: AgreementParty;
  signerName: string;
  signerDocumentHash: string | null;
  ipAddress: string | null;
  signedAt: string;
  provider: SignatureProvider;
}

/** Deterministic SHA-256 proof binding signer identity, metadata, timestamp, and exact terms hash. */
export function computeSignatureHash(payload: SignatureHashPayload): string {
  const canonical = [
    payload.agreementId,
    payload.termsHash,
    payload.party,
    payload.signerName.trim(),
    payload.signerDocumentHash ?? '',
    payload.ipAddress ?? '',
    payload.signedAt,
    payload.provider,
  ].join('|');
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

const DEFAULT_PROVIDER_URLS: Record<Exclude<SignatureProvider, 'INTERNAL'>, string> = {
  GOVBR: 'https://assinatura-api.iti.br/externo/v2',
  CLICKSIGN: 'https://app.clicksign.com/api/v3',
  DOCUSIGN: 'https://demo.docusign.net/restapi/v2.1',
};

/**
 * Creates the signature client for the installation's configured provider.
 * - `INTERNAL` uses built-in cryptographic signature evidence (no external calls).
 * - `GOVBR` / `CLICKSIGN` / `DOCUSIGN` dispatches envelopes to the configured API endpoint,
 *   or generates a deterministic sandbox envelope when no remote API key is configured.
 */
export function createSignatureClient(
  config: SignatureConfig,
  fetchFn: typeof fetch = fetch,
): SignatureProviderClient {
  const externalEnabled = config.provider !== 'INTERNAL';

  function verifyWebhook(signatureHeader: string | undefined, rawBody: string): boolean {
    if (!config.webhookSecret || !signatureHeader) return false;
    const expectedHmac = createHmac('sha256', config.webhookSecret)
      .update(rawBody, 'utf8')
      .digest('hex');
    const provided = signatureHeader.trim().replace(/^sha256=/i, '');
    // Only the HMAC is accepted: echoing the raw secret in a header must never authenticate.
    return safeEqual(provided, expectedHmac);
  }

  async function createEnvelope(input: CreateEnvelopeInput): Promise<EnvelopeResult> {
    if (config.provider === 'INTERNAL') {
      throw httpErrors.conflict(
        'Provedor externo de assinatura não está configurado nesta instalação',
      );
    }

    const baseUrl = (config.apiBaseUrl ?? DEFAULT_PROVIDER_URLS[config.provider]).replace(
      /\/+$/,
      '',
    );

    // When API credentials are configured, call the external provider's envelope creation endpoint.
    if (config.apiKey) {
      let response: Response;
      try {
        response = await fetchFn(`${baseUrl}/envelopes`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${config.apiKey}`,
          },
          body: JSON.stringify({
            externalId: input.agreementId,
            title: `Termo de Acordo - Chamado ${input.ticketTrackingCode}`,
            companyName: input.companyName,
            termsHash: input.termsHash,
            terms: input.terms,
            expiresAt: input.acceptanceDeadlineAt.toISOString(),
          }),
          signal: AbortSignal.timeout(config.timeoutMs),
        });
      } catch {
        throw httpErrors.serviceUnavailable(
          'Não foi possível contatar o provedor externo de assinatura.',
        );
      }
      if (!response.ok) {
        throw httpErrors.serviceUnavailable(
          'O provedor externo de assinatura recusou a criação do envelope.',
        );
      }
      const data = (await response.json()) as {
        envelopeId?: string;
        id?: string;
        signingUrl?: string;
        url?: string;
      };
      const externalEnvelopeId = data.envelopeId ?? data.id;
      const externalSigningUrl = data.signingUrl ?? data.url;
      if (!externalEnvelopeId || !externalSigningUrl) {
        throw httpErrors.serviceUnavailable(
          'Resposta inválida do provedor externo de assinatura.',
        );
      }
      return {
        externalEnvelopeId,
        externalSigningUrl,
        externalStatus: 'PENDING',
      };
    }

    // Sandbox/local fallback when provider is selected without remote API key.
    const externalEnvelopeId = `${config.provider.toLowerCase()}-${randomUUID()}`;
    const externalSigningUrl = `${baseUrl}/sign/${externalEnvelopeId}`;
    return {
      externalEnvelopeId,
      externalSigningUrl,
      externalStatus: 'PENDING',
    };
  }

  return {
    provider: config.provider,
    externalEnabled,
    createEnvelope,
    verifyWebhook,
  };
}
