import { describe, test, expect, beforeEach, afterEach, mock } from 'bun:test';
import { UPSAuthService } from '../carriers/ups/auth.ts';
import { AuthenticationError, NetworkError } from '../domain/errors.ts';
import oauthSuccess from './fixtures/ups-oauth-success.json';

const AUTH_CONFIG = {
  baseUrl: 'https://wwwcie.ups.com',
  clientId: 'test-client-id',
  clientSecret: 'test-client-secret',
};

describe('UPSAuthService', () => {
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  test('acquires a token from UPS OAuth endpoint', async () => {
    globalThis.fetch = mock(async () =>
      new Response(JSON.stringify(oauthSuccess), { status: 200 }),
    );

    const auth = new UPSAuthService(AUTH_CONFIG);
    const token = await auth.getToken();

    expect(token).toBe(oauthSuccess.access_token);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);

    // Verify the request was correctly formed
    const call = (globalThis.fetch as ReturnType<typeof mock>).mock.calls[0]!;
    const url = call[0] as string;
    const opts = call[1] as RequestInit;

    expect(url).toBe('https://wwwcie.ups.com/security/v1/oauth/token');
    expect(opts.method).toBe('POST');
    expect(opts.headers).toHaveProperty('Content-Type', 'application/x-www-form-urlencoded');
    expect(opts.headers).toHaveProperty(
      'Authorization',
      `Basic ${btoa('test-client-id:test-client-secret')}`,
    );
    expect(opts.body).toBe('grant_type=client_credentials');
  });

  test('caches token and reuses it on subsequent calls', async () => {
    // Token with expiry far in the future
    const futureToken = {
      ...oauthSuccess,
      issued_at: String(Date.now()),
      expires_in: '14399',
    };

    globalThis.fetch = mock(async () =>
      new Response(JSON.stringify(futureToken), { status: 200 }),
    );

    const auth = new UPSAuthService(AUTH_CONFIG);

    const token1 = await auth.getToken();
    const token2 = await auth.getToken();

    expect(token1).toBe(token2);
    // Only 1 fetch call -- second getToken() used cache
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  test('refreshes token when it has expired', async () => {
    // First token that is already expired
    const expiredToken = {
      ...oauthSuccess,
      access_token: 'expired-token',
      issued_at: String(Date.now() - 200_000), // 200s ago
      expires_in: '1', // Expired after 1 second
    };
    const freshToken = {
      ...oauthSuccess,
      access_token: 'fresh-token',
      issued_at: String(Date.now()),
      expires_in: '14399',
    };

    let callCount = 0;
    globalThis.fetch = mock(async () => {
      callCount++;
      const body = callCount === 1 ? expiredToken : freshToken;
      return new Response(JSON.stringify(body), { status: 200 });
    });

    const auth = new UPSAuthService(AUTH_CONFIG);

    // First call gets expiredToken, which caches it with an expired timestamp
    const token1 = await auth.getToken();
    expect(token1).toBe('expired-token');

    // Second call should detect expiry and refresh
    const token2 = await auth.getToken();
    expect(token2).toBe('fresh-token');
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  });

  test('throws AuthenticationError on non-OK response', async () => {
    globalThis.fetch = mock(async () =>
      new Response(JSON.stringify({ error: 'invalid_client' }), { status: 401 }),
    );

    const auth = new UPSAuthService(AUTH_CONFIG);

    expect(auth.getToken()).rejects.toBeInstanceOf(AuthenticationError);
  });

  test('throws NetworkError when fetch fails', async () => {
    globalThis.fetch = mock(async () => {
      throw new TypeError('Failed to fetch');
    });

    const auth = new UPSAuthService(AUTH_CONFIG);

    expect(auth.getToken()).rejects.toBeInstanceOf(NetworkError);
  });

  test('throws AuthenticationError on malformed JSON response', async () => {
    globalThis.fetch = mock(async () =>
      new Response('not-json', { status: 200, headers: { 'Content-Type': 'text/plain' } }),
    );

    const auth = new UPSAuthService(AUTH_CONFIG);

    expect(auth.getToken()).rejects.toBeInstanceOf(AuthenticationError);
  });

  test('clearCache forces a new token acquisition', async () => {
    const token1Data = {
      ...oauthSuccess,
      access_token: 'token-1',
      issued_at: String(Date.now()),
      expires_in: '14399',
    };
    const token2Data = {
      ...oauthSuccess,
      access_token: 'token-2',
      issued_at: String(Date.now()),
      expires_in: '14399',
    };

    let callCount = 0;
    globalThis.fetch = mock(async () => {
      callCount++;
      const body = callCount === 1 ? token1Data : token2Data;
      return new Response(JSON.stringify(body), { status: 200 });
    });

    const auth = new UPSAuthService(AUTH_CONFIG);

    const t1 = await auth.getToken();
    expect(t1).toBe('token-1');

    auth.clearCache();

    const t2 = await auth.getToken();
    expect(t2).toBe('token-2');
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  });
});
