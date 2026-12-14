import { AttendanceStatus, UserRole } from '@prisma/client';
import type { Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { AppError } from '../utils/http';
import { toNumber } from '../utils/dates';

export async function dashboard(req: Request, res: Response): Promise<void> {
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const year = today.getUTCFullYear();
  const month = today.getUTCMonth() + 1;

  if (req.user?.role === UserRole.EMPLOYEE) {
    if (!req.user.employeeId) throw new AppError(403, 'No employee profile is linked to this account.');
    const employeeId = req.user.employeeId;
    const [employee, attendance, balances, requests, payslips] = await prisma.$transaction([
      prisma.employee.findUnique({ where: { id: employeeId }, include: { department: { select: { name: true } }, designation: { select: { name: true } } } }),
      prisma.attendance.findMany({ where: { employeeId, date: today }, take: 1 }),
      prisma.leaveBalance.findMany({ where: { employeeId, year }, include: { leaveType: { select: { code: true, name: true } } } }),
      prisma.leaveRequest.findMany({ where: { employeeId }, include: { leaveType: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take: 5 }),
      prisma.payrollRecord.findMany({ where: { employeeId }, include: { period: { select: { year: true, month: true } } }, orderBy: { createdAt: 'desc' }, take: 3 }),
    ]);
    res.json({
      role: UserRole.EMPLOYEE,
      employee,
      todayAttendance: attendance[0] ?? null,
      leaveBalances: balances.map((item) => ({ ...item, available: toNumber(item.opening) + toNumber(item.accrued) - toNumber(item.used) })),
      recentLeaveRequests: requests,
      recentPayslips: payslips,
    });
    return;
  }

  const [totalEmployees, activeEmployees, byDepartment, todayRows, pendingLeaves, recentActivities] = await prisma.$transaction([
    prisma.employee.count(),
    prisma.employee.count({ where: { status: 'ACTIVE' } }),
    prisma.department.findMany({
      where: { active: true },
      include: { _count: { select: { employees: { where: { status: 'ACTIVE' } } } } },
      orderBy: { name: 'asc' },
    }),
    prisma.attendance.findMany({
      where: { date: today },
      include: { employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true, department: { select: { name: true } } } } },
    }),
    prisma.leaveRequest.count({ where: { status: 'PENDING' } }),
    prisma.auditLog.findMany({
      include: { actor: { select: { email: true, role: true } } },
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),
  ]);
  const payrollPeriod = req.user?.role === UserRole.HR_ADMIN
    ? await prisma.payrollPeriod.findUnique({
      where: { year_month: { year, month } },
      include: { records: { select: { gross: true, net: true }, take: 1000 } },
    })
    : null;
  res.json({
    role: req.user?.role,
    totalEmployees,
    activeEmployees,
    departmentCounts: byDepartment.map((item) => ({ department: item.name, count: item._count.employees })),
    today: {
      date: today.toISOString().slice(0, 10),
      present: todayRows.filter((item) => item.status === AttendanceStatus.PRESENT).length,
      absent: todayRows.filter((item) => item.status === AttendanceStatus.ABSENT).length,
      leave: todayRows.filter((item) => item.status === AttendanceStatus.LEAVE).length,
      weeklyOff: todayRows.filter((item) => item.status === AttendanceStatus.WEEKLY_OFF).length,
      records: todayRows,
    },
    pendingLeaveRequests: pendingLeaves,
    ...(req.user?.role === UserRole.HR_ADMIN ? { payroll: {
      year,
      month,
      status: payrollPeriod?.status ?? 'NOT_PROCESSED',
      gross: payrollPeriod?.records.reduce((sum, item) => sum + toNumber(item.gross), 0) ?? 0,
      net: payrollPeriod?.records.reduce((sum, item) => sum + toNumber(item.net), 0) ?? 0,
      records: payrollPeriod?.records.length ?? 0,
    } } : {}),
    recentActivities,
  });
}
