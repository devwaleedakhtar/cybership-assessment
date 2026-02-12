import { describe, test, expect, beforeEach, afterEach, mock } from 'bun:test';
import { UPSAuthService } from '../carriers/ups/auth.ts';
import { UPSClient } from '../carriers/ups/client.ts';
import { UPSRateService } from '../carriers/ups/rate.service.ts';
import {
  AuthenticationError,
  CarrierApiError,
  NetworkError,
  RateLimitError,
} from '../domain/errors.ts';
import type { RateRequest } from '../domain/types.ts';
import oauthSuccess from './fixtures/ups-oauth-success.json';
import rateSuccess from './fixtures/ups-rate-success.json';
import shopSuccess from './fixtures/ups-rate-shop-success.json';
import errorResponse from './fixtures/ups-error-response.json';

const AUTH_CONFIG = {
  baseUrl: 'https://wwwcie.ups.com',
  clientId: 'test-client-id',
  clientSecret: 'test-client-secret',
};

const CLIENT_CONFIG = {
  baseUrl: 'https://wwwcie.ups.com',
  timeoutMs: 5000,
};

const sampleRequest: RateRequest = {
  origin: {
    street: ['123 Main St'],
    city: 'TIMONIUM',
    state: 'MD',
    postalCode: '21093',
    countryCode: 'US',
  },
  destination: {
    street: ['456 Oak Ave'],
    city: 'Alpharetta',
    state: 'GA',
    postalCode: '30005',
    countryCode: 'US',
  },
  packages: [
    {
      weight: { value: 1, unit: 'LBS' },
      dimensions: { length: 5, width: 5, height: 5, unit: 'IN' },
    },
  ],
  serviceLevel: 'ground',
  shipperAccountNumber: '123456',
};

function makeOAuthResponse() {
  return new Response(
    JSON.stringify({
      ...oauthSuccess,
      issued_at: String(Date.now()),
      expires_in: '14399',
    }),
    { status: 200 },
  );
}

describe('UPSRateService', () => {
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  test('builds correct request and parses successful rate response', async () => {
    let requestCapture: { url: string; body: unknown } | null = null;

    globalThis.fetch = mock(async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = url.toString();
      if (urlStr.includes('/security/v1/oauth/token')) {
        return makeOAuthResponse();
      }
      // Capture the rating request
      requestCapture = { url: urlStr, body: JSON.parse(init?.body as string) };
      return new Response(JSON.stringify(rateSuccess), { status: 200 });
    });

    const auth = new UPSAuthService(AUTH_CONFIG);
    const client = new UPSClient(CLIENT_CONFIG, auth);
    const rateService = new UPSRateService(client);

    const quotes = await rateService.getRates(sampleRequest);

    // Verify the request was sent to the correct URL
    expect(requestCapture!.url).toContain('/api/rating/v2403/rate');

    // Verify request payload structure
    const body = requestCapture!.body as Record<string, unknown>;
    expect(body).toHaveProperty('RateRequest');

    // Verify response parsing
    expect(quotes).toHaveLength(1);
    expect(quotes[0]!.carrier).toBe('ups');
    expect(quotes[0]!.serviceLevel).toBe('ground');
    expect(quotes[0]!.totalCharge).toBe(15.54);
  });

  test('uses shop mode when no service level provided', async () => {
    let capturedUrl = '';

    globalThis.fetch = mock(async (url: string | URL | Request, _init?: RequestInit) => {
      const urlStr = url.toString();
      if (urlStr.includes('/security/v1/oauth/token')) {
        return makeOAuthResponse();
      }
      capturedUrl = urlStr;
      return new Response(JSON.stringify(shopSuccess), { status: 200 });
    });

    const auth = new UPSAuthService(AUTH_CONFIG);
    const client = new UPSClient(CLIENT_CONFIG, auth);
    const rateService = new UPSRateService(client);

    const shopRequest = { ...sampleRequest, serviceLevel: undefined };
    const quotes = await rateService.getRates(shopRequest);

    expect(capturedUrl).toContain('/api/rating/v2403/shop');
    expect(quotes).toHaveLength(3);
  });

  test('throws CarrierApiError on 400 response', async () => {
    globalThis.fetch = mock(async (url: string | URL | Request) => {
      const urlStr = url.toString();
      if (urlStr.includes('/security/v1/oauth/token')) {
        return makeOAuthResponse();
      }
      return new Response(JSON.stringify(errorResponse), { status: 400 });
    });

    const auth = new UPSAuthService(AUTH_CONFIG);
    const client = new UPSClient(CLIENT_CONFIG, auth);
    const rateService = new UPSRateService(client);

    expect(rateService.getRates(sampleRequest)).rejects.toBeInstanceOf(CarrierApiError);
  });

  test('throws AuthenticationError on 401 response', async () => {
    globalThis.fetch = mock(async (url: string | URL | Request) => {
      const urlStr = url.toString();
      if (urlStr.includes('/security/v1/oauth/token')) {
        return makeOAuthResponse();
      }
      return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 });
    });

    const auth = new UPSAuthService(AUTH_CONFIG);
    const client = new UPSClient(CLIENT_CONFIG, auth);
    const rateService = new UPSRateService(client);

    expect(rateService.getRates(sampleRequest)).rejects.toBeInstanceOf(AuthenticationError);
  });

  test('throws RateLimitError on 429 response', async () => {
    globalThis.fetch = mock(async (url: string | URL | Request) => {
      const urlStr = url.toString();
      if (urlStr.includes('/security/v1/oauth/token')) {
        return makeOAuthResponse();
      }
      return new Response('Rate limited', {
        status: 429,
        headers: { 'Retry-After': '60' },
      });
    });

    const auth = new UPSAuthService(AUTH_CONFIG);
    const client = new UPSClient(CLIENT_CONFIG, auth);
    const rateService = new UPSRateService(client);

    try {
      await rateService.getRates(sampleRequest);
      expect(true).toBe(false); // Should not reach here
    } catch (error) {
      expect(error).toBeInstanceOf(RateLimitError);
      expect((error as RateLimitError).retryAfterMs).toBe(60000);
    }
  });

  test('throws NetworkError when fetch fails', async () => {
    globalThis.fetch = mock(async (url: string | URL | Request) => {
      const urlStr = url.toString();
      if (urlStr.includes('/security/v1/oauth/token')) {
        return makeOAuthResponse();
      }
      throw new TypeError('Failed to fetch');
    });

    const auth = new UPSAuthService(AUTH_CONFIG);
    const client = new UPSClient(CLIENT_CONFIG, auth);
    const rateService = new UPSRateService(client);

    expect(rateService.getRates(sampleRequest)).rejects.toBeInstanceOf(NetworkError);
  });

  test('throws CarrierApiError on malformed JSON response', async () => {
    globalThis.fetch = mock(async (url: string | URL | Request) => {
      const urlStr = url.toString();
      if (urlStr.includes('/security/v1/oauth/token')) {
        return makeOAuthResponse();
      }
      return new Response('not-valid-json', { status: 200 });
    });

    const auth = new UPSAuthService(AUTH_CONFIG);
    const client = new UPSClient(CLIENT_CONFIG, auth);
    const rateService = new UPSRateService(client);

    expect(rateService.getRates(sampleRequest)).rejects.toBeInstanceOf(CarrierApiError);
  });

  test('throws CarrierApiError on 5xx response', async () => {
    globalThis.fetch = mock(async (url: string | URL | Request) => {
      const urlStr = url.toString();
      if (urlStr.includes('/security/v1/oauth/token')) {
        return makeOAuthResponse();
      }
      return new Response('Internal Server Error', { status: 500 });
    });

    const auth = new UPSAuthService(AUTH_CONFIG);
    const client = new UPSClient(CLIENT_CONFIG, auth);
    const rateService = new UPSRateService(client);

    try {
      await rateService.getRates(sampleRequest);
      expect(true).toBe(false); // Should not reach here
    } catch (error) {
      expect(error).toBeInstanceOf(CarrierApiError);
      expect((error as CarrierApiError).statusCode).toBe(500);
      expect((error as CarrierApiError).carrier).toBe('ups');
    }
  });

  test('throws NetworkError on request timeout', async () => {
    globalThis.fetch = mock(async (url: string | URL | Request) => {
      const urlStr = url.toString();
      if (urlStr.includes('/security/v1/oauth/token')) {
        return makeOAuthResponse();
      }
      // Simulate AbortSignal.timeout firing
      const err = new DOMException('The operation was aborted.', 'TimeoutError');
      throw err;
    });

    const auth = new UPSAuthService(AUTH_CONFIG);
    const client = new UPSClient(CLIENT_CONFIG, auth);
    const rateService = new UPSRateService(client);

    try {
      await rateService.getRates(sampleRequest);
      expect(true).toBe(false); // Should not reach here
    } catch (error) {
      expect(error).toBeInstanceOf(NetworkError);
      expect((error as NetworkError).message).toContain('timed out');
      expect((error as NetworkError).carrier).toBe('ups');
    }
  });

  test('includes correct auth and custom headers', async () => {
    let capturedHeaders: Record<string, string> = {};

    globalThis.fetch = mock(async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = url.toString();
      if (urlStr.includes('/security/v1/oauth/token')) {
        return makeOAuthResponse();
      }
      capturedHeaders = init?.headers as Record<string, string>;
      return new Response(JSON.stringify(rateSuccess), { status: 200 });
    });

    const auth = new UPSAuthService(AUTH_CONFIG);
    const client = new UPSClient(CLIENT_CONFIG, auth);
    const rateService = new UPSRateService(client);

    await rateService.getRates(sampleRequest);

    expect(capturedHeaders['Content-Type']).toBe('application/json');
    expect(capturedHeaders['Authorization']).toStartWith('Bearer ');
    expect(capturedHeaders['transactionSrc']).toBe('cybership');
    expect(capturedHeaders['transId']).toBeDefined();
    expect(capturedHeaders['transId']!.length).toBeLessThanOrEqual(32);
  });
});
