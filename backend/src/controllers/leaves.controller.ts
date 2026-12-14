import { AttendanceStatus, LeaveRequestStatus, Prisma, UserRole } from '@prisma/client';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireEmployeeOrHr } from '../middleware/auth';
import { parseDate, toNumber, workingDays } from '../utils/dates';
import { AppError } from '../utils/http';
import { writeAudit } from '../utils/audit';

const requestSchema = z.object({
  leaveTypeId: z.string().min(1),
  employeeId: z.string().optional(),
  startDate: z.string().date(),
  endDate: z.string().date(),
  reason: z.string().trim().min(3).max(500),
});

export async function listLeaveRequests(req: Request, res: Response): Promise<void> {
  const employeeId = req.user?.role === UserRole.EMPLOYEE ? req.user.employeeId : req.query.employeeId?.toString();
  if (req.user?.role === UserRole.EMPLOYEE && !employeeId) throw new AppError(403, 'No employee profile is linked to this account.');
  const status = typeof req.query.status === 'string' && Object.values(LeaveRequestStatus).includes(req.query.status as LeaveRequestStatus)
    ? req.query.status as LeaveRequestStatus
    : undefined;
  const requests = await prisma.leaveRequest.findMany({
    where: { ...(employeeId ? { employeeId } : {}), ...(status ? { status } : {}) },
    include: {
      employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true, department: { select: { name: true } } } },
      leaveType: { select: { id: true, code: true, name: true } },
      reviewer: { select: { id: true, email: true } },
    },
    orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    take: 500,
  });
  res.json({ requests });
}

export async function listLeaveTypes(_req: Request, res: Response): Promise<void> {
  const leaveTypes = await prisma.leaveType.findMany({ where: { active: true }, orderBy: { name: 'asc' } });
  res.json({ leaveTypes });
}

export async function listLeaveBalances(req: Request, res: Response): Promise<void> {
  const year = z.coerce.number().int().min(2000).max(2200).default(new Date().getUTCFullYear()).parse(req.query.year);
  const employeeId = req.user?.role === UserRole.EMPLOYEE ? req.user.employeeId : req.query.employeeId?.toString();
  if (req.user?.role === UserRole.EMPLOYEE && !employeeId) throw new AppError(403, 'No employee profile is linked to this account.');
  const balances = await prisma.leaveBalance.findMany({
    where: { year, ...(employeeId ? { employeeId } : {}) },
    include: {
      leaveType: { select: { id: true, code: true, name: true } },
      employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true } },
    },
    orderBy: [{ employee: { lastName: 'asc' } }, { leaveType: { name: 'asc' } }],
  });
  res.json({ balances: balances.map((item) => ({
    ...item,
    available: toNumber(item.opening) + toNumber(item.accrued) - toNumber(item.used),
  })) });
}

export async function createLeaveRequest(req: Request, res: Response): Promise<void> {
  const input = requestSchema.parse(req.body);
  const employeeId = req.user?.role === UserRole.EMPLOYEE ? req.user.employeeId : input.employeeId;
  if (!employeeId) throw new AppError(400, 'An employee must be selected.');
  if (req.user?.role === UserRole.EMPLOYEE) requireEmployeeOrHr(employeeId, req);
  const startDate = parseDate(input.startDate);
  const endDate = parseDate(input.endDate);
  if (endDate < startDate) throw new AppError(400, 'End date cannot be before start date.');
  if (startDate.getUTCFullYear() !== endDate.getUTCFullYear()) {
    throw new AppError(400, 'A leave request cannot cross calendar years. Submit separate requests for each leave year.');
  }
  const employee = await prisma.employee.findUnique({ where: { id: employeeId }, select: { id: true, joiningDate: true, exitDate: true } });
  if (!employee) throw new AppError(404, 'Employee was not found.');
  if (startDate < employee.joiningDate || (employee.exitDate && endDate > employee.exitDate)) {
    throw new AppError(400, 'Leave dates must fall within the employee’s employment period.');
  }
  if (!(await prisma.leaveType.findUnique({ where: { id: input.leaveTypeId, active: true } }))) {
    throw new AppError(400, 'Choose an active leave type.');
  }
  const created = await (async () => {
    try {
      return await prisma.$transaction(async (tx) => {
        const overlap = await tx.leaveRequest.findFirst({
          where: {
            employeeId,
            status: { in: [LeaveRequestStatus.PENDING, LeaveRequestStatus.APPROVED] },
            startDate: { lte: endDate },
            endDate: { gte: startDate },
          },
          select: { id: true },
        });
        if (overlap) throw new AppError(409, 'This request overlaps an existing pending or approved leave request.');
        const holidays = await tx.companyHoliday.findMany({
          where: { date: { gte: startDate, lte: endDate } },
          select: { date: true },
        });
        const days = workingDays(startDate, endDate, new Set(holidays.map((holiday) => holiday.date.toISOString().slice(0, 10)))).length;
        if (days < 1) throw new AppError(400, 'Leave request must include at least one scheduled workday.');
        return tx.leaveRequest.create({
          data: { employeeId, leaveTypeId: input.leaveTypeId, startDate, endDate, days, reason: input.reason },
          include: { leaveType: true, employee: { select: { employeeCode: true, firstName: true, lastName: true } } },
        });
      }, { isolationLevel: 'Serializable' });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        throw new AppError(409, 'A conflicting leave request was created at the same time. Refresh and review the current requests.');
      }
      throw error;
    }
  })();
  await writeAudit({ actorId: req.user?.id, action: 'CREATE', entity: 'LeaveRequest', entityId: created.id, metadata: { employeeId, days: toNumber(created.days) } });
  res.status(201).json({ request: created });
}

const decisionSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  reviewNote: z.string().trim().max(500).optional(),
});

export async function decideLeaveRequest(req: Request, res: Response): Promise<void> {
  const input = decisionSchema.parse(req.body);
  let requestId = req.params.id;
  const updated = await (async () => {
    try {
      return await prisma.$transaction(async (tx) => {
        const request = await tx.leaveRequest.findUnique({
          where: { id: req.params.id },
          include: { leaveType: true, employee: { select: { id: true, joiningDate: true } } },
        });
        if (!request) throw new AppError(404, 'Leave request was not found.');
        if (request.status !== LeaveRequestStatus.PENDING) throw new AppError(409, 'Only pending leave requests can be reviewed.');
        requestId = request.id;
        let leaveDays: Date[] | undefined;
        if (input.decision === 'APPROVED') {
          const overlappingApproved = await tx.leaveRequest.findFirst({
            where: {
              id: { not: request.id },
              employeeId: request.employeeId,
              status: LeaveRequestStatus.APPROVED,
              startDate: { lte: request.endDate },
              endDate: { gte: request.startDate },
            },
            select: { id: true },
          });
          if (overlappingApproved) throw new AppError(409, 'This request overlaps an already approved leave request.');
          const holidays = await tx.companyHoliday.findMany({
            where: { date: { gte: request.startDate, lte: request.endDate } },
            select: { date: true },
          });
          leaveDays = workingDays(request.startDate, request.endDate, new Set(holidays.map((holiday) => holiday.date.toISOString().slice(0, 10))));
          if (leaveDays.length < 1) throw new AppError(409, 'This leave request no longer includes a scheduled workday.');
          const year = request.startDate.getUTCFullYear();
          const balance = await tx.leaveBalance.upsert({
            where: { employeeId_leaveTypeId_year: { employeeId: request.employeeId, leaveTypeId: request.leaveTypeId, year } },
            create: { employeeId: request.employeeId, leaveTypeId: request.leaveTypeId, year },
            update: {},
          });
          const available = toNumber(balance.opening) + toNumber(balance.accrued) - toNumber(balance.used);
          if (available < leaveDays.length) throw new AppError(409, 'Insufficient leave balance for approval.');

          const existingAttendance = await tx.attendance.findMany({
            where: { employeeId: request.employeeId, date: { in: leaveDays } },
            select: { date: true, status: true },
          });
          const conflicts = existingAttendance.filter((record) => record.status !== AttendanceStatus.LEAVE);
          if (conflicts.length) throw new AppError(409, 'Attendance already exists for one or more requested dates. Resolve those entries before approval.');
          const existingDates = new Set(existingAttendance.map((record) => record.date.toISOString().slice(0, 10)));
          const employee = await tx.employee.findUniqueOrThrow({ where: { id: request.employeeId }, select: { shiftStart: true } });
          await tx.attendance.createMany({
            data: leaveDays.filter((day) => !existingDates.has(day.toISOString().slice(0, 10))).map((date) => ({
              employeeId: request.employeeId,
              date,
              status: AttendanceStatus.LEAVE,
              shiftStart: employee.shiftStart,
            })),
          });
          await tx.leaveBalance.update({
            where: { id: balance.id },
            data: { used: { increment: leaveDays.length } },
          });
        }
        return tx.leaveRequest.update({
          where: { id: request.id },
          data: {
            status: input.decision,
            ...(leaveDays ? { days: leaveDays.length } : {}),
            reviewerId: req.user!.id,
            reviewedAt: new Date(),
            reviewNote: input.reviewNote || null,
          },
          include: { leaveType: true, employee: { select: { employeeCode: true, firstName: true, lastName: true } } },
        });
      }, { isolationLevel: 'Serializable' });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        throw new AppError(409, 'A conflicting leave decision was recorded at the same time. Refresh and review the current requests.');
      }
      throw error;
    }
  })();
  await writeAudit({ actorId: req.user?.id, action: input.decision, entity: 'LeaveRequest', entityId: requestId });
  res.json({ request: updated });
}
