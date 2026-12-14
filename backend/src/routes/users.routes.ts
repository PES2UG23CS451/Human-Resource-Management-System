import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { createUser, listUsers, updateUser } from '../controllers/users.controller';
import { requireRoles } from '../middleware/auth';
import { asyncHandler } from '../utils/http';

const router = Router();
router.use(requireRoles(UserRole.HR_ADMIN));
router.get('/', asyncHandler(listUsers));
router.post('/', asyncHandler(createUser));
router.patch('/:id', asyncHandler(updateUser));
export default router;
