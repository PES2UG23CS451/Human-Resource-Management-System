import { Router } from 'express';
import { UserRole } from '@prisma/client';
import {
  createAdjustment,
  createSalaryStructure,
  getPayrollRules,
  listAdjustments,
  listMyPayslips,
  listPayrollRecords,
  listSalaryStructures,
  payslipPdf,
  processPayroll,
  updateSalaryStructure,
  updatePayrollRules,
} from '../controllers/payroll.controller';
import { requireRoles } from '../middleware/auth';
import { asyncHandler } from '../utils/http';

const router = Router();
router.get('/my-records', requireRoles(UserRole.EMPLOYEE), asyncHandler(listMyPayslips));
router.get('/records/:id/payslip.pdf', asyncHandler(payslipPdf));
router.get('/records', requireRoles(UserRole.HR_ADMIN), asyncHandler(listPayrollRecords));
router.get('/structures', requireRoles(UserRole.HR_ADMIN), asyncHandler(listSalaryStructures));
router.post('/structures', requireRoles(UserRole.HR_ADMIN), asyncHandler(createSalaryStructure));
router.patch('/structures/:id', requireRoles(UserRole.HR_ADMIN), asyncHandler(updateSalaryStructure));
router.get('/rules', requireRoles(UserRole.HR_ADMIN), asyncHandler(getPayrollRules));
router.put('/rules', requireRoles(UserRole.HR_ADMIN), asyncHandler(updatePayrollRules));
router.get('/adjustments', requireRoles(UserRole.HR_ADMIN), asyncHandler(listAdjustments));
router.post('/adjustments', requireRoles(UserRole.HR_ADMIN), asyncHandler(createAdjustment));
router.post('/process', requireRoles(UserRole.HR_ADMIN), asyncHandler(processPayroll));
export default router;
