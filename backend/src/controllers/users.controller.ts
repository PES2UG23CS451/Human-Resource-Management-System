import bcrypt from 'bcrypt';
import { Prisma, UserRole } from '@prisma/client';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AppError } from '../utils/http';
import { writeAudit } from '../utils/audit';

const createUserSchema = z.object({
  email: z.string().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(12).max(128),
  role: z.nativeEnum(UserRole),
  employeeId: z.string().optional().nullable(),
});
const updateUserSchema = z.object({
  email: z.string().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().max(128).optional(),
  role: z.nativeEnum(UserRole),
  employeeId: z.string().nullable().optional(),
}).superRefine((value, ctx) => {
  if (value.password && value.password.length < 12) {
    ctx.addIssue({ code: 'custom', message: 'Password must be at least 12 characters.', path: ['password'] });
  }
  if (value.role === UserRole.EMPLOYEE && !value.employeeId) {
    ctx.addIssue({ code: 'custom', message: 'Employee accounts must be linked to an employee record.', path: ['employeeId'] });
  }
  if (value.role !== UserRole.EMPLOYEE && value.employeeId) {
    ctx.addIssue({ code: 'custom', message: 'Only employee accounts can be linked to an employee record.', path: ['employeeId'] });
  }
});

export async function listUsers(_req: Request, res: Response): Promise<void> {
  const users = await prisma.user.findMany({
    select: { id: true, email: true, role: true, employeeId: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  });
  res.json({ users });
}

export async function createUser(req: Request, res: Response): Promise<void> {
  const input = createUserSchema.parse(req.body);
  if (input.role === UserRole.EMPLOYEE && !input.employeeId) throw new AppError(400, 'Employee accounts must be linked to an employee record.');
  if (input.role !== UserRole.EMPLOYEE && input.employeeId) throw new AppError(400, 'Only employee accounts can be linked to an employee record.');
  if (input.employeeId) {
    const employee = await prisma.employee.findUnique({ where: { id: input.employeeId }, select: { id: true, email: true, user: { select: { id: true } } } });
    if (!employee) throw new AppError(404, 'Employee record was not found.');
    if (employee.user) throw new AppError(409, 'This employee already has a login account.');
    if (employee.email.toLowerCase() !== input.email) throw new AppError(400, 'Login email must match the employee email.');
  }
  const passwordHash = await bcrypt.hash(input.password, 12);
  const user = await prisma.user.create({
    data: { email: input.email, passwordHash, role: input.role, employeeId: input.employeeId || null },
    select: { id: true, email: true, role: true, employeeId: true, createdAt: true },
  });
  await writeAudit({ actorId: req.user?.id, action: 'CREATE', entity: 'User', entityId: user.id, metadata: { role: user.role } });
  res.status(201).json({ user });
}

export async function updateUser(req: Request, res: Response): Promise<void> {
  const input = updateUserSchema.parse(req.body);
  const employeeId = input.role === UserRole.EMPLOYEE ? input.employeeId : null;
  const passwordHash = input.password ? await bcrypt.hash(input.password, 12) : undefined;

  let user;
  try {
    user = await prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({ where: { id: req.params.id } });
      if (!existing) throw new AppError(404, 'User account was not found.');

      const duplicateEmail = await tx.user.findFirst({
        where: { email: input.email, id: { not: existing.id } },
        select: { id: true },
      });
      if (duplicateEmail) throw new AppError(409, 'That email address already belongs to another account.');

      if (employeeId) {
        const employee = await tx.employee.findUnique({
          where: { id: employeeId },
          select: { id: true, email: true, user: { select: { id: true } } },
        });
        if (!employee) throw new AppError(404, 'Employee record was not found.');
        if (employee.user && employee.user.id !== existing.id) throw new AppError(409, 'This employee already has a login account.');
        if (employee.email.toLowerCase() !== input.email) throw new AppError(400, 'Login email must match the employee email.');
      }

      if (existing.role === UserRole.HR_ADMIN && input.role !== UserRole.HR_ADMIN) {
        if (existing.id === req.user?.id) throw new AppError(409, 'You cannot remove your own HR Admin access.');
        const adminCount = await tx.user.count({ where: { role: UserRole.HR_ADMIN } });
        if (adminCount <= 1) throw new AppError(409, 'At least one HR Admin account must remain.');
      }

      return tx.user.update({
        where: { id: existing.id },
        data: {
          email: input.email,
          role: input.role,
          employeeId,
          ...(passwordHash ? { passwordHash } : {}),
        },
        select: { id: true, email: true, role: true, employeeId: true, createdAt: true },
      });
    }, { isolationLevel: 'Serializable' });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppError(409, 'That email address already belongs to another account.');
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
      throw new AppError(409, 'Another account update conflicted with this change. Refresh and try again.');
    }
    throw error;
  }

  await writeAudit({
    actorId: req.user?.id,
    action: 'UPDATE',
    entity: 'User',
    entityId: user.id,
    metadata: { role: user.role, passwordReset: Boolean(passwordHash) },
  });
  res.json({ user });
}
