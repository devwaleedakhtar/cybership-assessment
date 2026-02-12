import type { Request, Response, NextFunction } from 'express';
import { CarrierError } from '../domain/errors.ts';

interface ErrorResponse {
  error: {
    code: string;
    message: string;
    carrier?: string;
    details?: unknown;
  };
}

/**
 * Global Express error handler.
 * Maps CarrierError subclasses to appropriate HTTP status codes + structured JSON.
 * Unknown errors return 500 with a generic message.
 */
export function errorHandler(
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof CarrierError) {
    const body: ErrorResponse = {
      error: {
        code: err.code,
        message: err.message,
        ...(err.carrier && { carrier: err.carrier }),
        ...(err.details && { details: err.details }),
      },
    };
    res.status(err.statusCode).json(body);
    return;
  }

  // Unexpected errors -- log and return generic 500
  console.error('Unhandled error:', err);
  const body: ErrorResponse = {
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
    },
  };
  res.status(500).json(body);
}
