import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { logger } from '../utils/logger.js';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode = 500, code = 'INTERNAL_ERROR') {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new AppError(`Route not found: ${req.method} ${req.path}`, 404, 'NOT_FOUND'));
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const requestId = res.locals.requestId as string | undefined;

  if (err instanceof ZodError) {
    logger.warn('Request validation error', {
      requestId,
      method: req.method,
      path: req.path,
      issueCount: err.issues.length,
    });

    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request input',
        issues: err.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      },
      requestId,
    });
    return;
  }

  if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
    logger.warn('Malformed JSON payload', {
      requestId,
      method: req.method,
      path: req.path,
    });

    res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body',
      },
      requestId,
    });
    return;
  }

  if (err instanceof AppError) {
    const logFn = err.statusCode >= 500 ? logger.error : logger.warn;
    logFn(err.message, {
      requestId,
      code: err.code,
      statusCode: err.statusCode,
      method: req.method,
      path: req.path,
    });

    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
      },
      requestId,
    });
    return;
  }

  logger.error('Unhandled server error', {
    requestId,
    method: req.method,
    path: req.path,
    error: err,
  });

  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    },
    requestId,
  });
}
