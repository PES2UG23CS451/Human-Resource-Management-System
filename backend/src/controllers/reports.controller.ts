import { UserRole } from '@prisma/client';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { dateRangeForMonth, parseDate, toNumber } from '../utils/dates';
import { AppError } from '../utils/http';

type Report = { title: string; columns: string[]; rows: (string | number)[][] };
const reportNames = ['employees', 'attendance', 'leave', 'payroll', 'joiners-exits'] as const;

export async function getReport(req: Request, res: Response): Promise<void> {
  const type = z.enum(reportNames).parse(req.params.type);
  if (type === 'payroll' && req.user?.role !== UserRole.HR_ADMIN) throw new AppError(403, 'Payroll reports are restricted to HR Admin.');
  const query = z.object({
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
    startDate: z.string().date().optional(),
    endDate: z.string().date().optional(),
    employeeId: z.string().optional(),
    departmentId: z.string().optional(),
    format: z.enum(['json', 'excel', 'pdf']).default('json'),
  }).parse(req.query);
  const current = new Date();
  const [year, monthNumber] = (query.month ?? `${current.getUTCFullYear()}-${String(current.getUTCMonth()+1).padStart(2,'0')}`).split('-').map(Number);
  const range = query.startDate && query.endDate
    ? { start: parseDate(query.startDate), end: parseDate(query.endDate) }
    : dateRangeForMonth(year, monthNumber);
  if (range.end < range.start) throw new AppError(400, 'End date cannot be before start date.');
  const report = await buildReport(type, query, range);
  if (query.format === 'json') {
    res.json({ report: { title: report.title, columns: report.columns, rows: report.rows } });
    return;
  }
  if (query.format === 'excel') {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(report.title.slice(0, 31));
    sheet.addRow(report.columns);
    sheet.addRows(report.rows);
    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF17365D' } };
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    report.columns.forEach((column, index) => {
      sheet.getColumn(index + 1).width = Math.min(36, Math.max(14, column.length + 3));
    });
    const buffer = await workbook.xlsx.writeBuffer();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${type}-${year}-${String(monthNumber).padStart(2, '0')}.xlsx"`);
    res.send(Buffer.from(buffer));
    return;
  }
  sendPdf(res, report, `${type}-${year}-${String(monthNumber).padStart(2, '0')}.pdf`);
}

async function buildReport(
  type: typeof reportNames[number],
  query: { employeeId?: string; departmentId?: string },
  range: { start: Date; end: Date },
): Promise<Report> {
  if (type === 'employees' || type === 'joiners-exits') {
    const where = {
      ...(query.employeeId ? { id: query.employeeId } : {}),
      ...(query.departmentId ? { departmentId: query.departmentId } : {}),
    };
    const employees = await prisma.employee.findMany({
      where,
      include: { department: { select: { name: true } }, designation: { select: { name: true } } },
      orderBy: [{ department: { name: 'asc' } }, { lastName: 'asc' }],
    });
    if (type === 'joiners-exits') {
      const rows: (string | number)[][] = [];
      for (const item of employees) {
        const name = `${item.firstName} ${item.lastName}`;
        if (item.joiningDate >= range.start && item.joiningDate <= range.end) {
          rows.push([item.employeeCode, name, item.department.name, 'New Joiner', item.joiningDate.toISOString().slice(0, 10)]);
        }
        if (item.exitDate && item.exitDate >= range.start && item.exitDate <= range.end) {
          rows.push([item.employeeCode, name, item.department.name, 'Exit', item.exitDate.toISOString().slice(0, 10)]);
        }
      }
      rows.sort((a, b) => String(a[4]).localeCompare(String(b[4])) || String(a[0]).localeCompare(String(b[0])));
      return { title: 'New Joiners and Exits', columns: ['Employee ID', 'Employee Name', 'Department', 'Event', 'Event Date'], rows };
    }
    const rows = employees.map((item) => [
      item.employeeCode, item.firstName, item.lastName, item.email, item.phone, item.designation.name, item.department.name,
      item.joiningDate.toISOString().slice(0, 10), item.status, item.exitDate?.toISOString().slice(0, 10) ?? '',
    ]);
    return { title: 'Employee Master', columns: ['Employee ID', 'First Name', 'Last Name', 'Email', 'Phone', 'Designation', 'Department', 'Joining Date', 'Status', 'Exit Date'], rows };
  }

  if (type === 'attendance') {
    const attendance = await prisma.attendance.findMany({
      where: {
        date: { gte: range.start, lte: range.end },
        ...(query.employeeId ? { employeeId: query.employeeId } : {}),
        ...(query.departmentId ? { employee: { departmentId: query.departmentId } } : {}),
      },
      include: { employee: { select: { employeeCode: true, firstName: true, lastName: true, department: { select: { name: true } } } } },
      orderBy: [{ date: 'asc' }, { employee: { lastName: 'asc' } }],
    });
    return {
      title: 'Monthly Attendance',
      columns: ['Date', 'Employee ID', 'Employee', 'Department', 'Status', 'Check In', 'Check Out', 'Late Minutes'],
      rows: attendance.map((item) => [
        item.date.toISOString().slice(0, 10), item.employee.employeeCode, `${item.employee.firstName} ${item.employee.lastName}`,
        item.employee.department.name, item.status, item.checkIn?.toISOString().slice(11, 16) ?? '',
        item.checkOut?.toISOString().slice(11, 16) ?? '', item.lateMinutes,
      ]),
    };
  }

  if (type === 'leave') {
    const year = range.start.getUTCFullYear();
    const balances = await prisma.leaveBalance.findMany({
      where: {
        year,
        ...(query.employeeId ? { employeeId: query.employeeId } : {}),
        ...(query.departmentId ? { employee: { departmentId: query.departmentId } } : {}),
      },
      include: {
        employee: { select: { employeeCode: true, firstName: true, lastName: true, department: { select: { name: true } } } },
        leaveType: { select: { code: true, name: true } },
      },
      orderBy: [{ employee: { lastName: 'asc' } }, { leaveType: { name: 'asc' } }],
    });
    return {
      title: 'Leave Summary',
      columns: ['Employee ID', 'Employee', 'Department', 'Leave Type', 'Opening', 'Accrued', 'Used', 'Available'],
      rows: balances.map((item) => [
        item.employee.employeeCode, `${item.employee.firstName} ${item.employee.lastName}`, item.employee.department.name,
        item.leaveType.name, toNumber(item.opening), toNumber(item.accrued), toNumber(item.used),
        toNumber(item.opening) + toNumber(item.accrued) - toNumber(item.used),
      ]),
    };
  }

  const payroll = await prisma.payrollRecord.findMany({
    where: {
      period: { year: range.start.getUTCFullYear(), month: range.start.getUTCMonth() + 1 },
      ...(query.employeeId ? { employeeId: query.employeeId } : {}),
      ...(query.departmentId ? { employee: { departmentId: query.departmentId } } : {}),
    },
    include: { employee: { select: { employeeCode: true, firstName: true, lastName: true, department: { select: { name: true } } } }, period: true },
    orderBy: { employee: { lastName: 'asc' } },
  });
  return {
    title: 'Payroll Summary',
    columns: ['Period', 'Employee ID', 'Employee', 'Department', 'Gross', 'Employee PF', 'Employee ESI', 'Professional Tax', 'Other Deductions', 'Net'],
    rows: payroll.map((item) => [
      `${item.period.year}-${String(item.period.month).padStart(2, '0')}`, item.employee.employeeCode,
      `${item.employee.firstName} ${item.employee.lastName}`, item.employee.department.name,
      toNumber(item.gross), toNumber(item.employeePf), toNumber(item.employeeEsi), toNumber(item.professionalTax),
      toNumber(item.otherDeductions), toNumber(item.net),
    ]),
  };
}

function sendPdf(res: Response, report: Report, filename: string): void {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 35, bufferPages: true });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  doc.pipe(res);
  doc.fontSize(18).fillColor('#12233f').text(`PeopleDesk · ${report.title}`);
  doc.moveDown(0.5).fontSize(8).fillColor('#344258').text(report.columns.join(' | '));
  doc.moveDown(0.4).fontSize(7);
  for (const row of report.rows) {
    if (doc.y > doc.page.height - 45) doc.addPage();
    doc.text(row.map(String).join(' | '), { width: doc.page.width - 70, lineGap: 2 });
  }
  doc.end();
}
