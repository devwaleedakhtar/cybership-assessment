/**
 * Structured error hierarchy for the carrier integration service.
 * Each error type maps to a specific failure mode and HTTP status code.
 */

export class CarrierError extends Error {
  public readonly code: string;
  public readonly carrier?: string;
  public readonly statusCode: number;
  public readonly details?: unknown;

  constructor(
    message: string,
    opts: {
      code: string;
      carrier?: string;
      statusCode?: number;
      details?: unknown;
      cause?: unknown;
    },
  ) {
    super(message, { cause: opts.cause });
    this.name = 'CarrierError';
    this.code = opts.code;
    this.carrier = opts.carrier;
    this.statusCode = opts.statusCode ?? 500;
    this.details = opts.details;
  }
}

/** OAuth token acquisition/refresh failures (401/403 from carrier) */
export class AuthenticationError extends CarrierError {
  constructor(
    message: string,
    opts: { carrier?: string; details?: unknown; cause?: unknown } = {},
  ) {
    super(message, {
      code: 'AUTH_FAILED',
      statusCode: 502,
      carrier: opts.carrier,
      details: opts.details,
      cause: opts.cause,
    });
    this.name = 'AuthenticationError';
  }
}

/** 429 Too Many Requests from the carrier API */
export class RateLimitError extends CarrierError {
  public readonly retryAfterMs?: number;

  constructor(
    message: string,
    opts: {
      carrier?: string;
      retryAfterMs?: number;
      details?: unknown;
      cause?: unknown;
    } = {},
  ) {
    super(message, {
      code: 'RATE_LIMITED',
      statusCode: 429,
      carrier: opts.carrier,
      details: opts.details,
      cause: opts.cause,
    });
    this.name = 'RateLimitError';
    this.retryAfterMs = opts.retryAfterMs;
  }
}

/** Carrier returned a well-formed error response (4xx/5xx with body) */
export class CarrierApiError extends CarrierError {
  constructor(
    message: string,
    opts: {
      carrier?: string;
      statusCode?: number;
      details?: unknown;
      cause?: unknown;
    } = {},
  ) {
    super(message, {
      code: 'CARRIER_API_ERROR',
      statusCode: opts.statusCode ?? 502,
      carrier: opts.carrier,
      details: opts.details,
      cause: opts.cause,
    });
    this.name = 'CarrierApiError';
  }
}

/** Network-level failures: timeouts, DNS errors, connection refused */
export class NetworkError extends CarrierError {
  constructor(
    message: string,
    opts: { carrier?: string; cause?: unknown } = {},
  ) {
    super(message, {
      code: 'NETWORK_ERROR',
      statusCode: 502,
      carrier: opts.carrier,
      cause: opts.cause,
    });
    this.name = 'NetworkError';
  }
}

/** Input validation failures (Zod parse errors) */
export class ValidationError extends CarrierError {
  constructor(
    message: string,
    opts: { details?: unknown; cause?: unknown } = {},
  ) {
    super(message, {
      code: 'VALIDATION_ERROR',
      statusCode: 400,
      details: opts.details,
      cause: opts.cause,
    });
    this.name = 'ValidationError';
  }
}
