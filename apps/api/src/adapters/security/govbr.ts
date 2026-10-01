import * as oidc from 'openid-client';

import type { GovBrConfig } from '../../config';
import { normalizeCpf } from '../../core/domain/cpf';

/** What the callback needs to finish a login the redirect started. */
export interface PendingGovBrLogin {
  readonly state: string;
  readonly nonce: string;
  readonly codeVerifier: string;
}

/** The verified identity Gov.br returned. It says who someone is, never what they may do. */
export interface GovBrIdentity {
  readonly subject: string;
  readonly claims: Readonly<Record<string, unknown>>;
}

/**
 * Staff sign-in through Gov.br: OpenID Connect authorization code with PKCE,
 * state and nonce.
 */
export class GovBrClient {
  private constructor(
    private readonly oidcConfig: oidc.Configuration,
    readonly config: GovBrConfig,
  ) {}

  /** Discovers the provider, so a wrong issuer stops startup rather than a login. */
  static async discover(config: GovBrConfig): Promise<GovBrClient> {
    const discovered = await oidc.discovery(
      new URL(config.issuer),
      config.clientId,
      config.clientSecret,
    );
    return new GovBrClient(discovered, config);
  }

  async start(): Promise<{ url: URL; pending: PendingGovBrLogin }> {
    const pending = {
      state: oidc.randomState(),
      nonce: oidc.randomNonce(),
      codeVerifier: oidc.randomPKCECodeVerifier(),
    };
    const url = oidc.buildAuthorizationUrl(this.oidcConfig, {
      redirect_uri: this.config.redirectUri,
      scope: this.config.scope,
      state: pending.state,
      nonce: pending.nonce,
      code_challenge: await oidc.calculatePKCECodeChallenge(pending.codeVerifier),
      code_challenge_method: 'S256',
    });
    return { url, pending };
  }

  /**
   * Exchanges the code the provider sent back. The callback URL is rebuilt
   * from the configured redirect URI plus the query the provider added, never
   * from request headers a client controls.
   */
  async finish(query: string, pending: PendingGovBrLogin): Promise<GovBrIdentity> {
    const callback = new URL(this.config.redirectUri);
    callback.search = query;
    const tokens = await oidc.authorizationCodeGrant(this.oidcConfig, callback, {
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
  }
}

/**
 * The CPF a Gov.br identity carries: the configured claim, falling back to the
 * subject, which Gov.br populates with the CPF. Never the email, which is
 * self-asserted and can change.
 */
export function cpfOf(identity: GovBrIdentity, cpfClaim: string): string | null {
  const claimed = identity.claims[cpfClaim];
  const value = typeof claimed === 'string' || typeof claimed === 'number' ? String(claimed) : null;
  return normalizeCpf(value) ?? normalizeCpf(identity.subject);
}
