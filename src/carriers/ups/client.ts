import type { UPSAuthService } from './auth.ts';
import type { UPSErrorResponsePayload } from './types.ts';
import {
  AuthenticationError,
  CarrierApiError,
  NetworkError,
  RateLimitError,
} from '../../domain/errors.ts';

export interface UPSClientConfig {
  baseUrl: string;
  /** Request timeout in milliseconds. Default: 30000 */
  timeoutMs?: number;
  /** Transaction source identifier */
  transactionSrc?: string;
}

/**
 * Low-level HTTP client for UPS APIs.
 * Handles auth header injection, timeouts, and error classification.
 */
export class UPSClient {
  private readonly timeoutMs: number;
  private readonly transactionSrc: string;

  constructor(
    private readonly config: UPSClientConfig,
    private readonly auth: UPSAuthService,
  ) {
    this.timeoutMs = config.timeoutMs ?? 30_000;
    this.transactionSrc = config.transactionSrc ?? 'cybership';
  }

  /**
   * Make an authenticated POST request to a UPS API endpoint.
   * @param path - API path after base URL (e.g. "/api/rating/v2403/rate")
   * @param body - JSON-serializable request body
   * @param queryParams - Optional query string parameters
   * @returns Parsed JSON response body
   */
  async post<TResponse>(
    path: string,
    body: unknown,
    queryParams?: Record<string, string>,
  ): Promise<TResponse> {
    const token = await this.auth.getToken();
    const url = this.buildUrl(path, queryParams);

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          transId: crypto.randomUUID().replace(/-/g, '').slice(0, 32),
          transactionSrc: this.transactionSrc,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'TimeoutError') {
        throw new NetworkError(
          `UPS API request timed out after ${this.timeoutMs}ms`,
          { carrier: 'ups', cause: error },
        );
      }
      throw new NetworkError('Failed to reach UPS API', {
        carrier: 'ups',
        cause: error,
      });
    }

    if (!response.ok) {
      await this.handleErrorResponse(response);
    }

    try {
      return (await response.json()) as TResponse;
    } catch (error) {
      throw new CarrierApiError('Failed to parse UPS API response as JSON', {
        carrier: 'ups',
        statusCode: response.status,
        cause: error,
      });
    }
  }

  private buildUrl(
    path: string,
    queryParams?: Record<string, string>,
  ): string {
    const url = new URL(path, this.config.baseUrl);
    if (queryParams) {
      for (const [key, value] of Object.entries(queryParams)) {
        if (value) url.searchParams.set(key, value);
      }
    }
    return url.toString();
  }

  private async handleErrorResponse(response: Response): never {
    let details: unknown;
    try {
      const errorBody = (await response.json()) as UPSErrorResponsePayload;
      details = errorBody;
    } catch {
      try {
        details = await response.text();
      } catch {
        details = null;
      }
    }

    const status = response.status;

    if (status === 401 || status === 403) {
      // Token may be expired; clear cache so next request re-authenticates
      this.auth.clearCache();
      throw new AuthenticationError(
        `UPS API authentication failed (${status})`,
        { carrier: 'ups', details },
      );
    }

    if (status === 429) {
      const retryAfter = response.headers.get('Retry-After');
      let retryAfterMs: number | undefined;
      if (retryAfter) {
        const parsed = parseInt(retryAfter, 10);
        retryAfterMs = isNaN(parsed) ? undefined : parsed * 1000;
      }
      throw new RateLimitError('UPS API rate limit exceeded', {
        carrier: 'ups',
        retryAfterMs,
        details,
      });
    }

    throw new CarrierApiError(
      `UPS API returned error status ${status}`,
      { carrier: 'ups', statusCode: status, details },
    );
  }
}
