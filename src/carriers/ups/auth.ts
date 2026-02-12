import type { UPSOAuthTokenResponse } from './types.ts';
import { AuthenticationError, NetworkError } from '../../domain/errors.ts';

interface TokenCache {
  accessToken: string;
  expiresAt: number; // Unix ms
}

export interface UPSAuthConfig {
  baseUrl: string;
  clientId: string;
  clientSecret: string;
}

/**
 * UPS OAuth 2.0 client-credentials token manager.
 * Acquires tokens, caches them, and transparently refreshes on expiry.
 */
export class UPSAuthService {
  private cache: TokenCache | null = null;
  /** Buffer in ms before actual expiry to trigger refresh (60s) */
  private static readonly EXPIRY_BUFFER_MS = 60_000;

  constructor(private readonly config: UPSAuthConfig) {}

  /**
   * Get a valid access token. Returns cached token if still valid,
   * otherwise acquires a fresh one from UPS OAuth endpoint.
   */
  async getToken(): Promise<string> {
    if (this.cache && Date.now() < this.cache.expiresAt) {
      return this.cache.accessToken;
    }
    return this.refreshToken();
  }

  /** Force a fresh token acquisition */
  async refreshToken(): Promise<string> {
    const url = `${this.config.baseUrl}/security/v1/oauth/token`;
    const credentials = btoa(
      `${this.config.clientId}:${this.config.clientSecret}`,
    );

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${credentials}`,
        },
        body: 'grant_type=client_credentials',
      });
    } catch (error) {
      throw new NetworkError('Failed to reach UPS OAuth endpoint', {
        carrier: 'ups',
        cause: error,
      });
    }

    if (!response.ok) {
      let details: unknown;
      try {
        details = await response.json();
      } catch {
        details = await response.text().catch(() => null);
      }
      throw new AuthenticationError(
        `UPS OAuth token request failed with status ${response.status}`,
        { carrier: 'ups', details },
      );
    }

    let body: UPSOAuthTokenResponse;
    try {
      body = (await response.json()) as UPSOAuthTokenResponse;
    } catch (error) {
      throw new AuthenticationError('Failed to parse UPS OAuth response', {
        carrier: 'ups',
        cause: error,
      });
    }

    if (!body.access_token) {
      throw new AuthenticationError(
        'UPS OAuth response missing access_token',
        { carrier: 'ups', details: body },
      );
    }

    const expiresInMs = Number(body.expires_in) * 1000;
    const issuedAt = Number(body.issued_at);

    if (isNaN(expiresInMs) || isNaN(issuedAt)) {
      throw new AuthenticationError(
        'UPS OAuth response contains invalid expires_in or issued_at',
        { carrier: 'ups', details: body },
      );
    }

    this.cache = {
      accessToken: body.access_token,
      expiresAt: issuedAt + expiresInMs - UPSAuthService.EXPIRY_BUFFER_MS,
    };

    return body.access_token;
  }

  /** Clear the cached token -- useful for testing */
  clearCache(): void {
    this.cache = null;
  }
}
