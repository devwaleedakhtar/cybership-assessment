import type { Request, Response, NextFunction } from 'express';
import type { z } from 'zod/v4';
import { ValidationError } from '../domain/errors.ts';

/**
 * Express middleware factory for Zod request body validation.
 * Parses req.body against the provided schema.
 * On success, replaces req.body with the parsed (typed) value.
 * On failure, throws a structured ValidationError.
 */
export function validate<T extends z.ZodType>(schema: T) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const formatted = result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      throw new ValidationError('Request validation failed', {
        details: formatted,
      });
    }
    req.body = result.data;
    next();
  };
}
