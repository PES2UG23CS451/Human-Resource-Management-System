import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { getOnboarding, initializeOnboarding, updateInductionTask, updateOnboardingDocument } from '../controllers/onboarding.controller';
import { requireRoles } from '../middleware/auth';
import { asyncHandler } from '../utils/http';

const router = Router();
router.get('/:employeeId', asyncHandler(getOnboarding));
router.post('/:employeeId/initialize', requireRoles(UserRole.HR_ADMIN, UserRole.HR_EXECUTIVE), asyncHandler(initializeOnboarding));
router.patch('/documents/:id', requireRoles(UserRole.HR_ADMIN, UserRole.HR_EXECUTIVE), asyncHandler(updateOnboardingDocument));
router.patch('/tasks/:id', requireRoles(UserRole.HR_ADMIN, UserRole.HR_EXECUTIVE), asyncHandler(updateInductionTask));
export default router;
