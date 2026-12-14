import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { createLeaveRequest, decideLeaveRequest, listLeaveBalances, listLeaveRequests, listLeaveTypes } from '../controllers/leaves.controller';
import { requireRoles } from '../middleware/auth';
import { asyncHandler } from '../utils/http';

const router = Router();
router.get('/types', asyncHandler(listLeaveTypes));
router.get('/balances', asyncHandler(listLeaveBalances));
router.get('/requests', asyncHandler(listLeaveRequests));
router.post('/requests', asyncHandler(createLeaveRequest));
router.patch('/requests/:id/decision', requireRoles(UserRole.HR_ADMIN, UserRole.HR_EXECUTIVE), asyncHandler(decideLeaveRequest));
export default router;
