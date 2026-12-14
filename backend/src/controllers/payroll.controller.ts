import { AdjustmentKind, PayrollPeriodStatus, UserRole } from '@prisma/client';
import PDFDocument from 'pdfkit';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireEmployeeOrHr } from '../middleware/auth';
import { dateRangeForMonth, parseDate, toNumber } from '../utils/dates';
import { AppError } from '../utils/http';
import { writeAudit } from '../utils/audit';
import { calculatePayroll } from '../utils/payroll-calculations';

const money = z.coerce.number().finite().min(0).max(100_000_000);
const structureSchema = z.object({
  employeeId: z.string().min(1),
  effectiveFrom: z.string().date(),
  effectiveTo: z.string().date().nullable().optional(),
  basic: money,
  hra: money.default(0),
  conveyance: money.default(0),
  specialAllowance: money.default(0),
  pfEligible: z.boolean().default(false),
  esiEligible: z.boolean().default(false),
  professionalTaxEligible: z.boolean().default(false),
});
const structureUpdateSchema = structureSchema.omit({ employeeId: true });

export async function listSalaryStructures(req: Request, res: Response): Promise<void> {
  const structures = await prisma.salaryStructure.findMany({
    where: req.query.employeeId ? { employeeId: String(req.query.employeeId) } : {},
    include: { employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true, department: { select: { name: true } } } } },
    orderBy: [{ employee: { lastName: 'asc' } }, { effectiveFrom: 'desc' }],
  });
  res.json({ structures });
}

export async function createSalaryStructure(req: Request, res: Response): Promise<void> {
  const input = structureSchema.parse(req.body);
  const from = parseDate(input.effectiveFrom);
  const to = input.effectiveTo ? parseDate(input.effectiveTo) : null;
  if (to && to < from) throw new AppError(400, 'Salary end date cannot be before its effective date.');
  const employee = await prisma.employee.findUnique({ where: { id: input.employeeId }, select: { id: true } });
  if (!employee) throw new AppError(404, 'Employee was not found.');
  const overlap = await prisma.salaryStructure.findFirst({
    where: {
      employeeId: input.employeeId,
      effectiveFrom: { lte: to ?? new Date('9999-12-31T00:00:00.000Z') },
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: from } }],
    },
  });
  if (overlap) throw new AppError(409, 'Salary structure dates overlap an existing structure.');
  const structure = await prisma.salaryStructure.create({
    data: { ...input, effectiveFrom: from, effectiveTo: to },
  });
  await writeAudit({ actorId: req.user?.id, action: 'CREATE', entity: 'SalaryStructure', entityId: structure.id, metadata: { employeeId: input.employeeId } });
  res.status(201).json({ structure });
}

export async function updateSalaryStructure(req: Request, res: Response): Promise<void> {
  const input = structureUpdateSchema.parse(req.body);
  const from = parseDate(input.effectiveFrom);
  const to = input.effectiveTo ? parseDate(input.effectiveTo) : null;
  if (to && to < from) throw new AppError(400, 'Salary end date cannot be before its effective date.');

  const structure = await prisma.$transaction(async (tx) => {
    const existing = await tx.salaryStructure.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new AppError(404, 'Salary structure was not found.');

    const overlap = await tx.salaryStructure.findFirst({
      where: {
        id: { not: existing.id },
        employeeId: existing.employeeId,
        effectiveFrom: { lte: to ?? new Date('9999-12-31T00:00:00.000Z') },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: from } }],
      },
    });
    if (overlap) throw new AppError(409, 'Salary structure dates overlap another structure for this employee.');

    const records = await tx.payrollRecord.findMany({
      where: { employeeId: existing.employeeId },
      select: { period: { select: { year: true, month: true, status: true } } },
    });
    const processedPeriods = records
      .filter((record) => record.period.status !== PayrollPeriodStatus.OPEN)
      .map((record) => dateRangeForMonth(record.period.year, record.period.month).end);
    const includesProcessedPeriod = (start: Date, end: Date | null) =>
      processedPeriods.some((periodEnd) => periodEnd >= start && (!end || periodEnd <= end));
    if (
      includesProcessedPeriod(existing.effectiveFrom, existing.effectiveTo)
      || includesProcessedPeriod(from, to)
    ) {
      throw new AppError(409, 'A salary structure used by processed payroll cannot be edited.');
    }

    return tx.salaryStructure.update({
      where: { id: existing.id },
      data: { ...input, effectiveFrom: from, effectiveTo: to },
    });
  }, { isolationLevel: 'Serializable' });

  await writeAudit({ actorId: req.user?.id, action: 'UPDATE', entity: 'SalaryStructure', entityId: structure.id, metadata: { employeeId: structure.employeeId } });
  res.json({ structure });
}

const rulesSchema = z.object({
  currency: z.string().trim().length(3).transform((value) => value.toUpperCase()),
  pfEnabled: z.boolean(),
  employeePfRate: z.coerce.number().min(0).max(1),
  employerPfRate: z.coerce.number().min(0).max(1),
  pfWageCeiling: money.nullable(),
  esiEnabled: z.boolean(),
  employeeEsiRate: z.coerce.number().min(0).max(1),
  employerEsiRate: z.coerce.number().min(0).max(1),
  esiWageCeiling: money.nullable(),
  professionalTaxEnabled: z.boolean(),
  professionalTaxFlat: money,
}).superRefine((value, ctx) => {
  if (value.esiEnabled && (!value.esiWageCeiling || value.employeeEsiRate + value.employerEsiRate === 0)) {
    ctx.addIssue({ code: 'custom', message: 'Enabled ESI requires a configured wage ceiling and non-zero contribution rate.', path: ['esiEnabled'] });
  }
  if (value.pfEnabled && value.employeePfRate + value.employerPfRate === 0) {
    ctx.addIssue({ code: 'custom', message: 'Enabled PF requires a non-zero employee or employer rate.', path: ['pfEnabled'] });
  }
  if (value.professionalTaxEnabled && value.professionalTaxFlat === 0) {
    ctx.addIssue({ code: 'custom', message: 'Professional tax requires an explicit configured amount.', path: ['professionalTaxFlat'] });
  }
});

export async function getPayrollRules(_req: Request, res: Response): Promise<void> {
  const rules = await prisma.payrollRule.upsert({ where: { id: 'default' }, create: { id: 'default' }, update: {} });
  res.json({ rules });
}

export async function updatePayrollRules(req: Request, res: Response): Promise<void> {
  const input = rulesSchema.parse(req.body);
  const rules = await prisma.payrollRule.upsert({
    where: { id: 'default' },
    create: { id: 'default', ...input, updatedById: req.user?.id },
    update: { ...input, updatedById: req.user?.id },
  });
  await writeAudit({ actorId: req.user?.id, action: 'UPDATE_RULES', entity: 'PayrollRule', entityId: rules.id });
  res.json({ rules });
}

export async function createAdjustment(req: Request, res: Response): Promise<void> {
  const input = z.object({
    employeeId: z.string().min(1),
    year: z.coerce.number().int().min(2000).max(2200),
    month: z.coerce.number().int().min(1).max(12),
    kind: z.nativeEnum(AdjustmentKind),
    description: z.string().trim().min(2).max(200),
    amount: money.positive(),
  }).parse(req.body);
  const employee = await prisma.employee.findUnique({ where: { id: input.employeeId }, select: { id: true } });
  if (!employee) throw new AppError(404, 'Employee was not found.');
  const period = await prisma.payrollPeriod.upsert({
    where: { year_month: { year: input.year, month: input.month } },
    create: { year: input.year, month: input.month },
    update: {},
  });
  if (period.status !== PayrollPeriodStatus.OPEN) throw new AppError(409, 'Adjustments cannot be changed after payroll is processed.');
  const adjustment = await prisma.payrollAdjustment.create({
    data: { employeeId: input.employeeId, periodId: period.id, kind: input.kind, description: input.description, amount: input.amount },
  });
  await writeAudit({ actorId: req.user?.id, action: 'CREATE', entity: 'PayrollAdjustment', entityId: adjustment.id });
  res.status(201).json({ adjustment });
}

export async function listAdjustments(req: Request, res: Response): Promise<void> {
  const input = z.object({
    year: z.coerce.number().int().min(2000).max(2200),
    month: z.coerce.number().int().min(1).max(12),
  }).parse(req.query);
  const adjustments = await prisma.payrollAdjustment.findMany({
    where: { period: { year: input.year, month: input.month } },
    include: {
      employee: { select: { employeeCode: true, firstName: true, lastName: true } },
      period: { select: { year: true, month: true, status: true } },
    },
    orderBy: [{ employee: { lastName: 'asc' } }, { kind: 'asc' }, { description: 'asc' }],
  });
  res.json({ adjustments });
}

export async function processPayroll(req: Request, res: Response): Promise<void> {
  const input = z.object({ year: z.coerce.number().int().min(2000).max(2200), month: z.coerce.number().int().min(1).max(12) }).parse(req.body);
  const { start, end } = dateRangeForMonth(input.year, input.month);
  const result = await prisma.$transaction(async (tx) => {
    const period = await tx.payrollPeriod.upsert({
      where: { year_month: { year: input.year, month: input.month } },
      create: { year: input.year, month: input.month },
      update: {},
    });
    if (period.status !== PayrollPeriodStatus.OPEN) throw new AppError(409, 'This payroll period has already been processed or closed.');
    const rules = await tx.payrollRule.findUnique({ where: { id: 'default' } });
    const employees = await tx.employee.findMany({
      where: {
        joiningDate: { lte: end },
        OR: [{ exitDate: null }, { exitDate: { gte: start } }],
      },
      include: {
        salaryStructures: {
          where: { effectiveFrom: { lte: end }, OR: [{ effectiveTo: null }, { effectiveTo: { gte: end } }] },
          orderBy: { effectiveFrom: 'desc' },
          take: 2,
        },
        payrollAdjustments: { where: { periodId: period.id } },
      },
    });
    const missing = employees.filter((employee) => employee.salaryStructures.length !== 1);
    if (missing.length) {
      throw new AppError(409, `Exactly one active salary structure is required for: ${missing.map((employee) => employee.employeeCode).join(', ')}.`);
    }
    const existing = await tx.payrollRecord.count({ where: { periodId: period.id } });
    if (existing) throw new AppError(409, 'Payroll records already exist for this period. Reopen or correct the period using an authorized payroll workflow.');
    const records = [];
    for (const employee of employees) {
      const salary = employee.salaryStructures[0];
      const calculation = calculatePayroll({
        basic: toNumber(salary.basic),
        hra: toNumber(salary.hra),
        conveyance: toNumber(salary.conveyance),
        specialAllowance: toNumber(salary.specialAllowance),
        pfEligible: salary.pfEligible,
        esiEligible: salary.esiEligible,
        professionalTaxEligible: salary.professionalTaxEligible,
        rules: rules ? {
          pfEnabled: rules.pfEnabled,
          employeePfRate: toNumber(rules.employeePfRate),
          employerPfRate: toNumber(rules.employerPfRate),
          pfWageCeiling: rules.pfWageCeiling === null ? null : toNumber(rules.pfWageCeiling),
          esiEnabled: rules.esiEnabled,
          employeeEsiRate: toNumber(rules.employeeEsiRate),
          employerEsiRate: toNumber(rules.employerEsiRate),
          esiWageCeiling: rules.esiWageCeiling === null ? null : toNumber(rules.esiWageCeiling),
          professionalTaxEnabled: rules.professionalTaxEnabled,
          professionalTaxFlat: toNumber(rules.professionalTaxFlat),
        } : null,
        adjustments: employee.payrollAdjustments.map((item) => ({ kind: item.kind, amount: toNumber(item.amount) })),
      });
      if (calculation.net < 0) throw new AppError(409, `Deductions exceed gross salary for ${employee.employeeCode}.`);
      records.push(await tx.payrollRecord.create({
        data: {
          employeeId: employee.id,
          periodId: period.id,
          ...calculation,
          currency: rules?.currency ?? 'INR',
        },
      }));
    }
    await tx.payrollPeriod.update({ where: { id: period.id }, data: { status: PayrollPeriodStatus.PROCESSED, processedAt: new Date() } });
    return { period, records };
  }, { isolationLevel: 'Serializable' });
  await writeAudit({ actorId: req.user?.id, action: 'PROCESS', entity: 'PayrollPeriod', entityId: result.period.id, metadata: { year: input.year, month: input.month, recordCount: result.records.length } });
  res.status(201).json({ period: result.period, processedCount: result.records.length });
}

export async function listPayrollRecords(req: Request, res: Response): Promise<void> {
  const input = z.object({ year: z.coerce.number().int().min(2000).max(2200).optional(), month: z.coerce.number().int().min(1).max(12).optional() }).parse(req.query);
  const records = await prisma.payrollRecord.findMany({
    where: {
      ...(input.year || input.month ? { period: { ...(input.year ? { year: input.year } : {}), ...(input.month ? { month: input.month } : {}) } } : {}),
    },
    include: {
      employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true, department: { select: { name: true } } } },
      period: { select: { year: true, month: true, status: true } },
    },
    orderBy: [{ period: { year: 'desc' } }, { period: { month: 'desc' } }, { employee: { lastName: 'asc' } }],
    take: 1000,
  });
  res.json({ records });
}

export async function listMyPayslips(req: Request, res: Response): Promise<void> {
  if (!req.user?.employeeId) throw new AppError(403, 'No employee profile is linked to this account.');
  const records = await prisma.payrollRecord.findMany({
    where: { employeeId: req.user.employeeId },
    include: { period: { select: { year: true, month: true, status: true } } },
    orderBy: [{ period: { year: 'desc' } }, { period: { month: 'desc' } }],
  });
  res.json({ records });
}

export async function payslipPdf(req: Request, res: Response): Promise<void> {
  const record = await prisma.payrollRecord.findUnique({
    where: { id: req.params.id },
    include: { employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true, department: { select: { name: true } } } }, period: true },
  });
  if (!record) throw new AppError(404, 'Payslip was not found.');
  if (req.user?.role === UserRole.EMPLOYEE) requireEmployeeOrHr(record.employeeId, req);
  else if (req.user?.role !== UserRole.HR_ADMIN) throw new AppError(403, 'Payroll access is restricted to HR Admin and the employee named on the payslip.');
  const doc = new PDFDocument({ size: 'A4', margin: 48 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="payslip-${record.employee.employeeCode}-${record.period.year}-${String(record.period.month).padStart(2, '0')}.pdf"`);
  doc.pipe(res);
  doc.fontSize(20).text('PeopleDesk · Payslip');
  doc.moveDown().fontSize(11).text(`Employee: ${record.employee.firstName} ${record.employee.lastName} (${record.employee.employeeCode})`);
  doc.text(`Department: ${record.employee.department.name}`);
  doc.text(`Pay period: ${record.period.year}-${String(record.period.month).padStart(2, '0')}`);
  doc.moveDown().text('Earnings', { underline: true });
  line(doc, 'Basic salary', record.basic.toString(), record.currency);
  line(doc, 'HRA', record.hra.toString(), record.currency);
  line(doc, 'Conveyance', record.conveyance.toString(), record.currency);
  line(doc, 'Special allowance', record.specialAllowance.toString(), record.currency);
  line(doc, 'Other earnings', record.otherEarnings.toString(), record.currency);
  line(doc, 'Gross pay', record.gross.toString(), record.currency);
  doc.moveDown().text('Deductions', { underline: true });
  line(doc, 'Employee PF', record.employeePf.toString(), record.currency);
  line(doc, 'Employee ESI', record.employeeEsi.toString(), record.currency);
  line(doc, 'Professional tax', record.professionalTax.toString(), record.currency);
  line(doc, 'Other deductions', record.otherDeductions.toString(), record.currency);
  doc.moveDown().fontSize(14).text(`Net pay: ${record.currency} ${record.net.toFixed(2)}`);
  doc.moveDown().fontSize(9).fillColor('gray').text('Confidential. This sample payslip is based on configured payroll rules and is not a statutory compliance document.');
  doc.end();
}

function line(doc: PDFKit.PDFDocument, label: string, value: string, currency: string): void {
  doc.fontSize(11).fillColor('black').text(label, { continued: true }).text(`${currency} ${Number(value).toFixed(2)}`, { align: 'right' });
}

