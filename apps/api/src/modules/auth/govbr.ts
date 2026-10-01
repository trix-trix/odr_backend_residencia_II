import * as oidc from 'openid-client';

import type { GovBrConfig } from '../../config';
import { normalizeCpf } from './staff';

// Staff sign-in through Gov.br: OIDC authorization code with PKCE, state and nonce.

export interface PendingLogin {
  state: string;
  nonce: string;
  codeVerifier: string;
}

export interface GovBrClient {
  readonly config: GovBrConfig;
  start(): Promise<{ url: URL; pending: PendingLogin }>;
  /** The verified identity; it says who someone is, never what they may do. */
  finish(
    query: string,
    pending: PendingLogin,
  ): Promise<{ subject: string; claims: Record<string, unknown> }>;
}

/** Discovery runs at startup, so a wrong issuer fails there rather than at a login. */
export async function createGovBrClient(config: GovBrConfig): Promise<GovBrClient> {
  const provider = await oidc.discovery(
    new URL(config.issuer),
    config.clientId,
    config.clientSecret,
  );
  return {
    config,
    async start() {
      const pending = {
        state: oidc.randomState(),
        nonce: oidc.randomNonce(),
        codeVerifier: oidc.randomPKCECodeVerifier(),
      };
      const url = oidc.buildAuthorizationUrl(provider, {
        redirect_uri: config.redirectUri,
        scope: config.scope,
        state: pending.state,
        nonce: pending.nonce,
        code_challenge: await oidc.calculatePKCECodeChallenge(pending.codeVerifier),
        code_challenge_method: 'S256',
      });
      return { url, pending };
    },
    async finish(query, pending) {
      // Rebuilt from the configured redirect URI, never from request headers.
      const callback = new URL(config.redirectUri);
      callback.search = query;
      const tokens = await oidc.authorizationCodeGrant(provider, callback, {
        pkceCodeVerifier: pending.codeVerifier,
        expectedState: pending.state,
        expectedNonce: pending.nonce,
        idTokenExpected: true,
      });
      const claims = tokens.claims();
      if (!claims) {
        throw new Error('Gov.br returned no ID token');
      }
      return { subject: claims.sub, claims };
    },
  };
}

/** The configured claim, else the subject (Gov.br sets it to the CPF). Never the email. */
export function cpfOf(
  identity: { subject: string; claims: Record<string, unknown> },
  claim: string,
) {
  const value = identity.claims[claim];
  const claimed = typeof value === 'string' || typeof value === 'number' ? String(value) : null;
  return normalizeCpf(claimed) ?? normalizeCpf(identity.subject);
}
