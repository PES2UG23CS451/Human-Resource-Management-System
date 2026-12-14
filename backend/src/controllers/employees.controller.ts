import { EmploymentStatus, UserRole } from '@prisma/client';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireEmployeeOrHr } from '../middleware/auth';
import { AppError } from '../utils/http';
import { parseDate } from '../utils/dates';
import { writeAudit } from '../utils/audit';

const employeeInput = z.object({
  employeeCode: z.string().trim().min(2).max(32),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().email().max(254).transform((value) => value.toLowerCase()),
  phone: z.string().trim().min(5).max(32),
  departmentId: z.string().min(1),
  designationId: z.string().min(1),
  joiningDate: z.string().date(),
  status: z.nativeEnum(EmploymentStatus).optional(),
  exitDate: z.string().date().optional().nullable(),
  address: z.string().trim().max(500).optional().nullable(),
  emergencyContact: z.string().trim().max(120).optional().nullable(),
});

const includeEmployee = {
  department: { select: { id: true, name: true } },
  designation: { select: { id: true, name: true } },
} as const;

export async function listEmployees(req: Request, res: Response): Promise<void> {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const departmentId = typeof req.query.departmentId === 'string' ? req.query.departmentId : undefined;
  const status = typeof req.query.status === 'string' && Object.values(EmploymentStatus).includes(req.query.status as EmploymentStatus)
    ? req.query.status as EmploymentStatus
    : undefined;
  const where = {
    ...(req.user?.role === UserRole.EMPLOYEE ? { id: req.user.employeeId ?? '__no_employee__' } : {}),
    ...(departmentId ? { departmentId } : {}),
    ...(status ? { status } : {}),
    ...(search ? {
      OR: [
        { employeeCode: { contains: search, mode: 'insensitive' as const } },
        { firstName: { contains: search, mode: 'insensitive' as const } },
        { lastName: { contains: search, mode: 'insensitive' as const } },
        { email: { contains: search, mode: 'insensitive' as const } },
      ],
    } : {}),
  };
  const [total, employees] = await prisma.$transaction([
    prisma.employee.count({ where }),
    prisma.employee.findMany({ where, include: includeEmployee, orderBy: [{ status: 'asc' }, { lastName: 'asc' }, { firstName: 'asc' }], skip: (page - 1) * limit, take: limit }),
  ]);
  res.json({ employees, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
}

export async function getEmployee(req: Request, res: Response): Promise<void> {
  requireEmployeeOrHr(req.params.id, req);
  const result = await prisma.employee.findUnique({ where: { id: req.params.id }, include: includeEmployee });
  if (!result) throw new AppError(404, 'Employee was not found.');
  res.json({ employee: result });
}

export async function createEmployee(req: Request, res: Response): Promise<void> {
  const input = employeeInput.parse(req.body);
  const department = await prisma.department.findUnique({ where: { id: input.departmentId } });
  const designation = await prisma.designation.findUnique({ where: { id: input.designationId } });
  if (!department || !department.active) throw new AppError(400, 'Choose an active department.');
  if (!designation) throw new AppError(400, 'Choose a valid designation.');
  if (designation.departmentId && designation.departmentId !== department.id) {
    throw new AppError(400, 'The designation does not belong to the selected department.');
  }
  const start = parseDate(input.joiningDate);
  const end = input.exitDate ? parseDate(input.exitDate) : null;
  if (end && end < start) throw new AppError(400, 'Exit date cannot be before joining date.');
  if (input.status === EmploymentStatus.EXITED && !end) throw new AppError(400, 'Exit date is required for an exited employee.');
  const leaveTypes = await prisma.leaveType.findMany({ where: { active: true } });
  const employee = await prisma.$transaction(async (tx) => {
    const created = await tx.employee.create({
      data: {
        employeeCode: input.employeeCode,
        firstName: input.firstName,
        lastName: input.lastName,
        email: input.email,
        phone: input.phone,
        departmentId: input.departmentId,
        designationId: input.designationId,
        joiningDate: start,
        status: input.status ?? EmploymentStatus.ACTIVE,
        exitDate: end,
        address: input.address || null,
        emergencyContact: input.emergencyContact || null,
      },
      include: includeEmployee,
    });
    const year = new Date().getUTCFullYear();
    await tx.leaveBalance.createMany({
      data: leaveTypes.map((leaveType) => ({ employeeId: created.id, leaveTypeId: leaveType.id, year, accrued: leaveType.annualEntitlement })),
      skipDuplicates: true,
    });
    await tx.onboardingDocument.createMany({
      data: ['Offer letter', 'Appointment letter', 'Identity proof', 'PAN verification', 'Education certificates', 'Bank details status', 'Emergency contact']
        .map((documentType) => ({ employeeId: created.id, documentType })),
      skipDuplicates: true,
    });
    await tx.inductionTask.createMany({
      data: ['Company overview', 'Policies and code of conduct', 'Attendance and leave workflow', 'Payroll and payslip access', 'Safety and security briefing', 'Role and manager introduction']
        .map((title) => ({ employeeId: created.id, title })),
      skipDuplicates: true,
    });
    return created;
  });
  await writeAudit({ actorId: req.user?.id, action: 'CREATE', entity: 'Employee', entityId: employee.id });
  res.status(201).json({ employee });
}

export async function updateEmployee(req: Request, res: Response): Promise<void> {
  const input = employeeInput.partial().parse(req.body);
  if (input.joiningDate && input.exitDate && input.exitDate < input.joiningDate) {
    throw new AppError(400, 'Exit date cannot be before joining date.');
  }
  if (input.departmentId && !(await prisma.department.findUnique({ where: { id: input.departmentId, active: true } }))) {
    throw new AppError(400, 'Choose an active department.');
  }
  if (input.designationId) {
    const designation = await prisma.designation.findUnique({ where: { id: input.designationId } });
    if (!designation) throw new AppError(400, 'Choose a valid designation.');
    const departmentId = input.departmentId ?? (await prisma.employee.findUnique({ where: { id: req.params.id }, select: { departmentId: true } }))?.departmentId;
    if (designation.departmentId && designation.departmentId !== departmentId) {
      throw new AppError(400, 'The designation does not belong to the selected department.');
    }
  }
  const data = {
    ...input,
    ...(input.joiningDate ? { joiningDate: parseDate(input.joiningDate) } : {}),
    ...(input.exitDate ? { exitDate: parseDate(input.exitDate) } : {}),
    ...(input.exitDate === null ? { exitDate: null } : {}),
    ...(input.address === undefined ? {} : { address: input.address || null }),
    ...(input.emergencyContact === undefined ? {} : { emergencyContact: input.emergencyContact || null }),
  };
  if (input.status === EmploymentStatus.EXITED && input.exitDate === undefined) {
    throw new AppError(400, 'Exit date is required when deactivating an employee.');
  }
  const employee = await prisma.employee.update({ where: { id: req.params.id }, data, include: includeEmployee });
  await writeAudit({ actorId: req.user?.id, action: 'UPDATE', entity: 'Employee', entityId: employee.id });
  res.json({ employee });
}

export async function deactivateEmployee(req: Request, res: Response): Promise<void> {
  const employee = await prisma.employee.update({
    where: { id: req.params.id },
    data: { status: EmploymentStatus.EXITED, exitDate: new Date(new Date().toISOString().slice(0, 10)) },
    include: includeEmployee,
  });
  await writeAudit({ actorId: req.user?.id, action: 'DEACTIVATE', entity: 'Employee', entityId: employee.id });
  res.json({ employee });
}
