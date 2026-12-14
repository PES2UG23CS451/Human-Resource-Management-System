import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { config } from '../config/env';
import { prisma } from '../lib/prisma';
import { AppError } from '../utils/http';
import { writeAudit } from '../utils/audit';

const loginSchema = z.object({
  email: z.string().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(128),
});

const safeUser = (user: {
  id: string;
  email: string;
  role: string;
  employee?: { id: string; employeeCode: string; firstName: string; lastName: string } | null;
}) => ({
  id: user.id,
  email: user.email,
  role: user.role,
  employee: user.employee
    ? { id: user.employee.id, employeeCode: user.employee.employeeCode, name: `${user.employee.firstName} ${user.employee.lastName}` }
    : null,
});

export async function login(req: Request, res: Response): Promise<void> {
  const input = loginSchema.parse(req.body);
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    include: { employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true } } },
  });
  if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) {
    throw new AppError(401, 'Email or password is incorrect.');
  }

  const token = jwt.sign({ type: 'access' }, config.JWT_SECRET, {
    subject: user.id,
    algorithm: 'HS256',
    expiresIn: config.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
  res.cookie('hrms_access', token, {
    httpOnly: true,
    secure: config.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: 8 * 60 * 60 * 1000,
  });
  await writeAudit({ actorId: user.id, action: 'LOGIN', entity: 'User', entityId: user.id });
  res.json({ user: safeUser(user) });
}

export async function logout(req: Request, res: Response): Promise<void> {
  if (req.user) await writeAudit({ actorId: req.user.id, action: 'LOGOUT', entity: 'User', entityId: req.user.id });
  res.clearCookie('hrms_access', {
    httpOnly: true,
    secure: config.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
  });
  res.status(204).end();
}

export async function currentUser(req: Request, res: Response): Promise<void> {
  if (!req.user) throw new AppError(401, 'Please sign in to continue.');
  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    include: { employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true } } },
  });
  if (!user) throw new AppError(401, 'Account is unavailable.');
  res.json({ user: safeUser(user) });
}
