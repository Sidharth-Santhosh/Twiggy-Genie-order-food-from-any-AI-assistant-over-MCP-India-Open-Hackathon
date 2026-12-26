import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { authenticateBearerToken, CommerceError } from '@twiggy/commerce';
import type { DatabaseClient } from '@twiggy/database';
import type { UserProfile } from '@twiggy/shared';

export interface AuthenticatedRequest extends Request {
  authUser?: UserProfile;
  authJti?: string;
}

export function requireAuth(db: DatabaseClient) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    const queryToken = typeof req.query.token === 'string' ? req.query.token : undefined;
    const raw = authHeader || (queryToken ? `Bearer ${queryToken}` : '');

    if (!raw) {
      res.status(401).json({
        error: { code: 'UNAUTHORIZED', message: 'Missing Authorization Bearer token.' },
      });
      return;
    }

    try {
      const { user, jti } = await authenticateBearerToken(db, raw);
      req.authUser = user;
      req.authJti = jti;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function optionalAuth(db: DatabaseClient) {
  return async (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      next();
      return;
    }
    try {
      const { user, jti } = await authenticateBearerToken(db, authHeader);
      req.authUser = user;
      req.authJti = jti;
    } catch {
      // Ignore invalid optional auth on public catalog browsing
    }
    next();
  };
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof CommerceError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details ?? null,
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    const issueMessages = err.issues.map((i) => i.message).filter(Boolean);
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: issueMessages.length > 0 ? issueMessages.join(' ') : 'Invalid request payload.',
        issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      },
    });
    return;
  }

  const message = err instanceof Error ? err.message : 'Internal server error';
  console.error('[API Error]', err);
  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: process.env.NODE_ENV === 'production' ? 'Internal server error' : message,
    },
  });
}
