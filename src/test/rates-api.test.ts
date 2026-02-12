import { describe, test, expect, beforeEach, afterEach, mock } from 'bun:test';
import express from 'express';
import type http from 'node:http';
import { CarrierRegistry } from '../carriers/registry.ts';
import { UPSProvider } from '../carriers/ups/index.ts';
import { RateShoppingService } from '../services/rate-shopping.service.ts';
import { RatesController } from '../controllers/rates.controller.ts';
import { createRatesRouter } from '../routes/rates.routes.ts';
import { errorHandler } from '../middlewares/error-handler.ts';
import oauthSuccess from './fixtures/ups-oauth-success.json';
import rateSuccess from './fixtures/ups-rate-success.json';
import shopSuccess from './fixtures/ups-rate-shop-success.json';

const validBody = {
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

function createTestApp() {
  const app = express();
  app.use(express.json());

  const registry = new CarrierRegistry();
  registry.register(
    new UPSProvider({
      baseUrl: 'https://wwwcie.ups.com',
      clientId: 'test-id',
      clientSecret: 'test-secret',
      accountNumber: '123456',
    }),
  );

  const rateService = new RateShoppingService(registry);
  const controller = new RatesController(rateService);
  app.use('/api/v1/rates', createRatesRouter(controller));
  app.use(errorHandler);

  return app;
}

/**
 * Inject a request into an Express app without starting a real HTTP server.
 * Uses Node's http.IncomingMessage with a proper mock socket.
 */
function inject(
  app: express.Express,
  method: string,
  path: string,
  body?: unknown,
): Promise<{ statusCode: number; body: unknown }> {
  return new Promise((resolve, reject) => {
    const { Duplex } = require('node:stream');
    const { IncomingMessage, ServerResponse } = require('node:http');

    const bodyStr = body ? JSON.stringify(body) : '';

    // Create a mock socket with required methods
    const mockSocket = new Duplex({
      read() {},
      write(_chunk: unknown, _enc: unknown, cb: () => void) { cb(); },
    });
    mockSocket.remoteAddress = '127.0.0.1';

    // Build a real IncomingMessage
    const req = new IncomingMessage(mockSocket);
    req.method = method;
    req.url = path;
    req.headers = {
      'content-type': 'application/json',
      'content-length': String(Buffer.byteLength(bodyStr)),
      host: 'localhost',
    };

    // Push body data into the request stream
    req.push(bodyStr);
    req.push(null);

    // Create a real ServerResponse
    const res = new ServerResponse(req);
    res.assignSocket(mockSocket);

    // Capture the response body
    const chunks: Buffer[] = [];
    const origEnd = res.end.bind(res);

    res.end = function (chunk?: unknown, ...args: unknown[]) {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string));
      }
      const raw = Buffer.concat(chunks).toString();
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = raw;
      }
      resolve({ statusCode: res.statusCode, body: parsed });
      return res;
    } as typeof res.end;

    const origWrite = res.write.bind(res);
    res.write = function (chunk: unknown, ...args: unknown[]) {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string));
      }
      return true;
    } as typeof res.write;

    app(req, res, (err: unknown) => {
      if (err) reject(err);
    });
  });
}

describe('Rates API Integration', () => {
  let originalFetch: typeof globalThis.fetch;
  let app: express.Express;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    app = createTestApp();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  test('POST /api/v1/rates returns rate quotes', async () => {
    globalThis.fetch = mock(async (url: string | URL | Request) => {
      const urlStr = url.toString();
      if (urlStr.includes('/security/v1/oauth/token')) return makeOAuthResponse();
      return new Response(JSON.stringify(rateSuccess), { status: 200 });
    });

    const res = await inject(app, 'POST', '/api/v1/rates', validBody);

    expect(res.statusCode).toBe(200);
    const data = res.body as { success: boolean; data: { quotes: unknown[] } };
    expect(data.success).toBe(true);
    expect(data.data.quotes).toHaveLength(1);
  });

  test('POST /api/v1/rates/shop returns multi-service quotes', async () => {
    globalThis.fetch = mock(async (url: string | URL | Request) => {
      const urlStr = url.toString();
      if (urlStr.includes('/security/v1/oauth/token')) return makeOAuthResponse();
      return new Response(JSON.stringify(shopSuccess), { status: 200 });
    });

    const shopBody = { ...validBody, serviceLevel: undefined };
    const res = await inject(app, 'POST', '/api/v1/rates/shop', shopBody);

    expect(res.statusCode).toBe(200);
    const data = res.body as { success: boolean; data: { quotes: unknown[]; errors: unknown[] } };
    expect(data.success).toBe(true);
    expect(data.data.quotes.length).toBeGreaterThan(0);
  });

  test('POST /api/v1/rates returns 400 on invalid body', async () => {
    const res = await inject(app, 'POST', '/api/v1/rates', {
      origin: { city: 'test' },
    });

    expect(res.statusCode).toBe(400);
    const data = res.body as { error: { code: string } };
    expect(data.error.code).toBe('VALIDATION_ERROR');
  });

  test('POST /api/v1/rates returns 400 on empty body', async () => {
    const res = await inject(app, 'POST', '/api/v1/rates', {});

    expect(res.statusCode).toBe(400);
    const data = res.body as { error: { code: string; details: unknown } };
    expect(data.error.code).toBe('VALIDATION_ERROR');
    expect(data.error.details).toBeDefined();
  });

  test('POST /api/v1/rates propagates carrier API errors with structured format', async () => {
    globalThis.fetch = mock(async (url: string | URL | Request) => {
      const urlStr = url.toString();
      if (urlStr.includes('/security/v1/oauth/token')) return makeOAuthResponse();
      return new Response(
        JSON.stringify({ response: { errors: [{ code: '111210', message: 'Service unavailable' }] } }),
        { status: 400 },
      );
    });

    const res = await inject(app, 'POST', '/api/v1/rates', validBody);

    expect(res.statusCode).not.toBe(200);
    const data = res.body as { error: { code: string; message: string; carrier?: string } };
    expect(data.error).toBeDefined();
    expect(data.error.code).toBe('CARRIER_API_ERROR');
    expect(data.error.message).toBeDefined();
    expect(data.error.carrier).toBe('ups');
  });
});
