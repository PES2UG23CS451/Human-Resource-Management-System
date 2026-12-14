import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { createEmployee, deactivateEmployee, getEmployee, listEmployees, updateEmployee } from '../controllers/employees.controller';
import { requireRoles } from '../middleware/auth';
import { asyncHandler } from '../utils/http';

const router = Router();
router.get('/', asyncHandler(listEmployees));
router.get('/:id', asyncHandler(getEmployee));
router.post('/', requireRoles(UserRole.HR_ADMIN, UserRole.HR_EXECUTIVE), asyncHandler(createEmployee));
router.patch('/:id', requireRoles(UserRole.HR_ADMIN, UserRole.HR_EXECUTIVE), asyncHandler(updateEmployee));
router.delete('/:id', requireRoles(UserRole.HR_ADMIN), asyncHandler(deactivateEmployee));

export default router;
