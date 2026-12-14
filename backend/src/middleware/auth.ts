import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { UserRole } from '@prisma/client';
import { config } from '../config/env';
import { prisma } from '../lib/prisma';
import { AppError, asyncHandler } from '../utils/http';

type TokenPayload = { sub: string; type: 'access' };

export const authenticate = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const token = req.cookies?.hrms_access;
  if (!token) throw new AppError(401, 'Please sign in to continue.');

  let payload: TokenPayload;
  try {
    payload = jwt.verify(token, config.JWT_SECRET, { algorithms: ['HS256'] }) as TokenPayload;
  } catch {
    throw new AppError(401, 'Your session is invalid or expired.');
  }
  if (payload.type !== 'access' || !payload.sub) throw new AppError(401, 'Invalid access token.');

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, email: true, role: true, employeeId: true },
  });
  if (!user) throw new AppError(401, 'Account is unavailable.');
  req.user = user;
  next();
});

export function requireRoles(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new AppError(401, 'Please sign in to continue.'));
    if (!roles.includes(req.user.role)) return next(new AppError(403, 'You do not have permission to perform this action.'));
    next();
  };
}

export function requireEmployeeOrHr(employeeId: string, req: Request): void {
  if (!req.user) throw new AppError(401, 'Please sign in to continue.');
  if (req.user.role === UserRole.EMPLOYEE && req.user.employeeId !== employeeId) {
    throw new AppError(403, 'You may only access your own employee records.');
  }
}
