import type { ErrorRequestHandler, RequestHandler } from 'express';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import { AppError } from '../utils/http';

export const notFound: RequestHandler = (_req, _res, next) => {
  next(new AppError(404, 'The requested API resource was not found.'));
};

export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  if (error instanceof AppError) {
    res.status(error.status).json({ error: { message: error.message, code: error.code } });
    return;
  }
  if (error instanceof ZodError) {
    res.status(400).json({
      error: {
        message: 'Please correct the highlighted input.',
        code: 'VALIDATION_ERROR',
        details: error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
      },
    });
    return;
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      res.status(409).json({ error: { message: 'A record with one of these unique values already exists.', code: 'DUPLICATE_RECORD' } });
      return;
    }
    if (error.code === 'P2025') {
      res.status(404).json({ error: { message: 'The requested record no longer exists.', code: 'RECORD_NOT_FOUND' } });
      return;
    }
  }
  console.error(error);
  res.status(500).json({ error: { message: 'An unexpected server error occurred.', code: 'INTERNAL_ERROR' } });
};
