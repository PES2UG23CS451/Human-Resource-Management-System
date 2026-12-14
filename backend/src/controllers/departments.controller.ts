import type { Request, Response } from 'express';
import { prisma } from '../lib/prisma';

export async function listDepartments(_req: Request, res: Response): Promise<void> {
  const rows = await prisma.department.findMany({
    where: { active: true },
    include: {
      _count: { select: { employees: { where: { status: 'ACTIVE' } } } },
      designations: { select: { id: true, name: true }, orderBy: { name: 'asc' } },
    },
    orderBy: { name: 'asc' },
  });
  res.json({ departments: rows.map((row) => ({ ...row, activeEmployeeCount: row._count.employees })) });
}
