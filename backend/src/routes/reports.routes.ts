import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { getReport } from '../controllers/reports.controller';
import { requireRoles } from '../middleware/auth';
import { asyncHandler } from '../utils/http';

const router = Router();
router.use(requireRoles(UserRole.HR_ADMIN, UserRole.HR_EXECUTIVE));
router.get('/:type', asyncHandler(getReport));
export default router;
