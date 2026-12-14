import { AttendanceStatus, LeaveRequestStatus, UserRole } from '@prisma/client';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireEmployeeOrHr } from '../middleware/auth';
import { parseDate, parseTime, timeToMinutes } from '../utils/dates';
import { AppError } from '../utils/http';
import { writeAudit } from '../utils/audit';
import { calculateAttendanceMetrics } from '../utils/attendance-metrics';

const attendanceSchema = z.object({
  employeeId: z.string().min(1),
  date: z.string().date(),
  status: z.nativeEnum(AttendanceStatus),
  shiftStart: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  checkIn: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional().nullable(),
  checkOut: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
});

export async function listAttendance(req: Request, res: Response): Promise<void> {
  const start = typeof req.query.startDate === 'string' ? parseDate(req.query.startDate) : undefined;
  const end = typeof req.query.endDate === 'string' ? parseDate(req.query.endDate) : undefined;
  const employeeId = req.user?.role === UserRole.EMPLOYEE ? req.user.employeeId : req.query.employeeId?.toString();
  const where = {
    ...(employeeId ? { employeeId } : {}),
    ...(start || end ? { date: { ...(start ? { gte: start } : {}), ...(end ? { lte: end } : {}) } } : {}),
  };
  const [total, attendance] = await prisma.$transaction([
    prisma.attendance.count({ where }),
    prisma.attendance.findMany({
      where,
      include: { employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true, department: { select: { name: true } } } } },
      orderBy: [{ date: 'desc' }, { employee: { lastName: 'asc' } }],
      take: 500,
    }),
  ]);
  res.json({ attendance, pagination: { returned: attendance.length, total } });
}

export async function createAttendance(req: Request, res: Response): Promise<void> {
  const input = attendanceSchema.parse(req.body);
  if (req.user?.role === UserRole.EMPLOYEE) throw new AppError(403, 'Employees cannot create or edit attendance entries.');
  const employee = await prisma.employee.findUnique({ where: { id: input.employeeId }, select: { id: true, status: true, joiningDate: true, exitDate: true, shiftStart: true } });
  if (!employee) throw new AppError(404, 'Employee was not found.');
  const date = parseDate(input.date);
  if (date < employee.joiningDate || (employee.exitDate && date > employee.exitDate)) {
    throw new AppError(400, 'Attendance date must fall within the employee’s employment period.');
  }
  const checkIn = parseTime(input.checkIn ?? undefined);
  const checkOut = parseTime(input.checkOut ?? undefined);
  const shiftStart = parseTime(input.shiftStart) ?? employee.shiftStart;
  if (checkIn && checkOut && timeToMinutes(checkOut) !== null && timeToMinutes(checkIn)! > timeToMinutes(checkOut)!) {
    throw new AppError(400, 'Check-out time cannot be earlier than check-in time.');
  }
  const lateMinutes = input.status === AttendanceStatus.PRESENT && checkIn
    ? Math.max(0, (timeToMinutes(checkIn) ?? 0) - (timeToMinutes(shiftStart) ?? 0))
    : 0;
  const record = await prisma.$transaction(async (tx) => {
    if (await tx.companyHoliday.findUnique({ where: { date }, select: { id: true } })) {
      throw new AppError(409, 'Attendance cannot be recorded on a company holiday.');
    }
    return tx.attendance.create({
      data: {
        employeeId: employee.id,
        date,
        status: input.status,
        shiftStart,
        checkIn,
        checkOut,
        lateMinutes,
        notes: input.notes || null,
      },
      include: { employee: { select: { employeeCode: true, firstName: true, lastName: true } } },
    });
  }, { isolationLevel: 'Serializable' });
  await writeAudit({ actorId: req.user?.id, action: 'CREATE', entity: 'Attendance', entityId: record.id, metadata: { employeeId: record.employeeId, date: input.date, status: record.status } });
  res.status(201).json({ attendance: record });
}

export async function updateAttendance(req: Request, res: Response): Promise<void> {
  const input = attendanceSchema.partial().parse(req.body);
  if (req.user?.role === UserRole.EMPLOYEE) throw new AppError(403, 'Employees cannot create or edit attendance entries.');
  const existing = await prisma.attendance.findUnique({ where: { id: req.params.id } });
  if (!existing) throw new AppError(404, 'Attendance record was not found.');
  const employeeId = input.employeeId ?? existing.employeeId;
  const date = input.date ? parseDate(input.date) : existing.date;
  const shift = input.shiftStart !== undefined ? parseTime(input.shiftStart)! : existing.shiftStart;
  const checkIn = input.checkIn !== undefined ? parseTime(input.checkIn ?? undefined) : existing.checkIn;
  const checkOut = input.checkOut !== undefined ? parseTime(input.checkOut ?? undefined) : existing.checkOut;
  if (checkIn && checkOut && timeToMinutes(checkIn)! > timeToMinutes(checkOut)!) {
    throw new AppError(400, 'Check-out time cannot be earlier than check-in time.');
  }
  const status = input.status ?? existing.status;
  const employee = await prisma.employee.findUnique({ where: { id: employeeId }, select: { joiningDate: true, exitDate: true } });
  if (!employee) throw new AppError(404, 'Employee was not found.');
  if (date < employee.joiningDate || (employee.exitDate && date > employee.exitDate)) {
    throw new AppError(400, 'Attendance date must fall within the employee’s employment period.');
  }
  const lateMinutes = status === AttendanceStatus.PRESENT && checkIn && shift
    ? Math.max(0, (timeToMinutes(checkIn) ?? 0) - (timeToMinutes(shift) ?? 0))
    : 0;
  const updated = await prisma.$transaction(async (tx) => {
    if (await tx.companyHoliday.findUnique({ where: { date }, select: { id: true } })) {
      throw new AppError(409, 'Attendance cannot be recorded on a company holiday.');
    }
    return tx.attendance.update({
      where: { id: existing.id },
      data: {
        employeeId,
        date,
        status,
        shiftStart: shift,
        checkIn,
        checkOut,
        lateMinutes,
        ...(input.notes === undefined ? {} : { notes: input.notes || null }),
      },
    });
  }, { isolationLevel: 'Serializable' });
  await writeAudit({ actorId: req.user?.id, action: 'UPDATE', entity: 'Attendance', entityId: updated.id });
  res.json({ attendance: updated });
}

export async function attendanceSummary(req: Request, res: Response): Promise<void> {
  const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).parse(req.query.month);
  const [year, monthNumber] = month.split('-').map(Number);
  const start = new Date(Date.UTC(year, monthNumber - 1, 1));
  const end = new Date(Date.UTC(year, monthNumber, 0));
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const calculationEnd = end < today ? end : today;
  const employeeId = req.user?.role === UserRole.EMPLOYEE ? req.user.employeeId : req.query.employeeId?.toString();
  const employees = await prisma.employee.findMany({
    where: {
      ...(employeeId ? { id: employeeId } : {}),
      ...(req.query.departmentId ? { departmentId: String(req.query.departmentId) } : {}),
      ...(req.user?.role === UserRole.EMPLOYEE ? { id: req.user.employeeId ?? '__no_employee__' } : {}),
    },
    include: { department: { select: { name: true } } },
  });
  const holidays = calculationEnd >= start
    ? await prisma.companyHoliday.findMany({ where: { date: { gte: start, lte: calculationEnd } }, select: { date: true } })
    : [];
  const holidayDates = new Set(holidays.map((holiday) => holiday.date.toISOString().slice(0, 10)));
  const results = await Promise.all(employees.map(async (employee) => {
    const records = calculationEnd >= start
      ? await prisma.attendance.findMany({ where: { employeeId: employee.id, date: { gte: start, lte: calculationEnd } } })
      : [];
    const metrics = calculateAttendanceMetrics({
      start,
      end: calculationEnd,
      employmentStart: employee.joiningDate,
      employmentEnd: employee.exitDate && employee.exitDate < calculationEnd ? employee.exitDate : calculationEnd,
      records,
      holidayDates,
    });
    return {
      employeeId: employee.id,
      employeeCode: employee.employeeCode,
      name: `${employee.firstName} ${employee.lastName}`,
      department: employee.department.name,
      ...metrics,
    };
  }));
  res.json({ month, summary: results });
}

export async function listCompanyHolidays(req: Request, res: Response): Promise<void> {
  const year = z.coerce.number().int().min(2000).max(2200).default(new Date().getUTCFullYear()).parse(req.query.year);
  const start = new Date(Date.UTC(year, 0, 1));
  const end = new Date(Date.UTC(year + 1, 0, 1));
  const holidays = await prisma.companyHoliday.findMany({
    where: { date: { gte: start, lt: end } },
    orderBy: { date: 'asc' },
  });
  res.json({ holidays });
}

export async function createCompanyHoliday(req: Request, res: Response): Promise<void> {
  const input = z.object({
    date: z.string().date(),
    name: z.string().trim().min(2).max(100),
  }).parse(req.body);
  const date = parseDate(input.date);
  const holiday = await prisma.$transaction(async (tx) => {
    if (await tx.companyHoliday.findUnique({ where: { date }, select: { id: true } })) {
      throw new AppError(409, 'A company holiday is already configured for this date.');
    }
    const attendance = await tx.attendance.findFirst({ where: { date }, select: { id: true } });
    if (attendance) throw new AppError(409, 'Resolve existing attendance entries before adding a company holiday on this date.');
    const leave = await tx.leaveRequest.findFirst({
      where: {
        status: { in: [LeaveRequestStatus.PENDING, LeaveRequestStatus.APPROVED] },
        startDate: { lte: date },
        endDate: { gte: date },
      },
      select: { id: true },
    });
    if (leave) throw new AppError(409, 'A pending or approved leave request includes this date.');
    return tx.companyHoliday.create({ data: { date, name: input.name } });
  }, { isolationLevel: 'Serializable' });
  await writeAudit({ actorId: req.user?.id, action: 'CREATE', entity: 'CompanyHoliday', entityId: holiday.id, metadata: { date: input.date } });
  res.status(201).json({ holiday });
}

export async function deleteCompanyHoliday(req: Request, res: Response): Promise<void> {
  const deletedId = await prisma.$transaction(async (tx) => {
    const holiday = await tx.companyHoliday.findUnique({ where: { id: req.params.id } });
    if (!holiday) throw new AppError(404, 'Company holiday was not found.');
    const leave = await tx.leaveRequest.findFirst({
      where: {
        status: { in: [LeaveRequestStatus.PENDING, LeaveRequestStatus.APPROVED] },
        startDate: { lte: holiday.date },
        endDate: { gte: holiday.date },
      },
      select: { id: true },
    });
    if (leave) throw new AppError(409, 'Resolve pending or approved leave requests before removing this holiday.');
    await tx.companyHoliday.delete({ where: { id: holiday.id } });
    return holiday.id;
  }, { isolationLevel: 'Serializable' });
  await writeAudit({ actorId: req.user?.id, action: 'DELETE', entity: 'CompanyHoliday', entityId: deletedId });
  res.status(204).end();
}
