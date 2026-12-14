import { InductionStatus, OnboardingStatus, UserRole } from '@prisma/client';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireEmployeeOrHr } from '../middleware/auth';
import { AppError } from '../utils/http';
import { writeAudit } from '../utils/audit';

const documents = [
  'Offer letter', 'Appointment letter', 'Identity proof', 'PAN verification',
  'Education certificates', 'Bank details status', 'Emergency contact',
];
const tasks = [
  'Company overview', 'Policies and code of conduct', 'Attendance and leave workflow',
  'Payroll and payslip access', 'Safety and security briefing', 'Role and manager introduction',
];

export async function getOnboarding(req: Request, res: Response): Promise<void> {
  const employeeId = req.params.employeeId;
  requireEmployeeOrHr(employeeId, req);
  const onboarding = await loadOnboarding(employeeId);
  res.json(onboarding);
}

async function loadOnboarding(employeeId: string) {
  const employee = await prisma.employee.findUnique({
    where: { id: employeeId },
    select: {
      id: true, employeeCode: true, firstName: true, lastName: true, joiningDate: true,
      onboardingDocuments: { include: { verifiedBy: { select: { email: true } } }, orderBy: { documentType: 'asc' } },
      inductionTasks: { orderBy: { title: 'asc' } },
    },
  });
  if (!employee) throw new AppError(404, 'Employee was not found.');
  const done = employee.onboardingDocuments.filter((item) => item.status === OnboardingStatus.VERIFIED || item.status === OnboardingStatus.NOT_APPLICABLE).length;
  const tasksDone = employee.inductionTasks.filter((item) => item.status !== InductionStatus.PENDING).length;
  const total = employee.onboardingDocuments.length + employee.inductionTasks.length;
  const complete = done + tasksDone;
  return {
    onboarding: employee,
    progress: { complete, total, percentage: total ? Math.round((complete / total) * 100) : 0 },
  };
}

export async function initializeOnboarding(req: Request, res: Response): Promise<void> {
  const employeeId = req.params.employeeId;
  const employee = await prisma.employee.findUnique({ where: { id: employeeId }, select: { id: true } });
  if (!employee) throw new AppError(404, 'Employee was not found.');
  await prisma.$transaction([
    prisma.onboardingDocument.createMany({
      data: documents.map((documentType) => ({ employeeId, documentType })),
      skipDuplicates: true,
    }),
    prisma.inductionTask.createMany({
      data: tasks.map((title) => ({ employeeId, title })),
      skipDuplicates: true,
    }),
  ]);
  await writeAudit({ actorId: req.user?.id, action: 'INITIALIZE', entity: 'Onboarding', entityId: employeeId });
  res.json(await loadOnboarding(employeeId));
}

export async function updateOnboardingDocument(req: Request, res: Response): Promise<void> {
  const input = z.object({
    status: z.nativeEnum(OnboardingStatus),
    notes: z.string().trim().max(500).optional().nullable(),
  }).parse(req.body);
  const document = await prisma.onboardingDocument.update({
    where: { id: req.params.id },
    data: {
      status: input.status,
      notes: input.notes || null,
      verifiedById: input.status === OnboardingStatus.VERIFIED ? req.user?.id : null,
      verifiedAt: input.status === OnboardingStatus.VERIFIED ? new Date() : null,
    },
  });
  await writeAudit({ actorId: req.user?.id, action: 'UPDATE_STATUS', entity: 'OnboardingDocument', entityId: document.id });
  res.json({ document });
}

export async function updateInductionTask(req: Request, res: Response): Promise<void> {
  const input = z.object({ status: z.nativeEnum(InductionStatus) }).parse(req.body);
  const task = await prisma.inductionTask.update({
    where: { id: req.params.id },
    data: { status: input.status, completedAt: input.status === InductionStatus.COMPLETE ? new Date() : null },
  });
  await writeAudit({ actorId: req.user?.id, action: 'UPDATE_STATUS', entity: 'InductionTask', entityId: task.id });
  res.json({ task });
}

export const onboardingHrRoles = [UserRole.HR_ADMIN, UserRole.HR_EXECUTIVE] as const;
