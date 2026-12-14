import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { attendanceSummary, createAttendance, createCompanyHoliday, deleteCompanyHoliday, listAttendance, listCompanyHolidays, updateAttendance } from '../controllers/attendance.controller';
import { requireRoles } from '../middleware/auth';
import { asyncHandler } from '../utils/http';

const router = Router();
router.get('/', asyncHandler(listAttendance));
router.get('/summary', asyncHandler(attendanceSummary));
router.get('/holidays', asyncHandler(listCompanyHolidays));
router.post('/holidays', requireRoles(UserRole.HR_ADMIN, UserRole.HR_EXECUTIVE), asyncHandler(createCompanyHoliday));
router.delete('/holidays/:id', requireRoles(UserRole.HR_ADMIN, UserRole.HR_EXECUTIVE), asyncHandler(deleteCompanyHoliday));
router.post('/', requireRoles(UserRole.HR_ADMIN, UserRole.HR_EXECUTIVE), asyncHandler(createAttendance));
router.patch('/:id', requireRoles(UserRole.HR_ADMIN, UserRole.HR_EXECUTIVE), asyncHandler(updateAttendance));
export default router;
