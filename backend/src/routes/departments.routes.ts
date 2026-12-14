import { Router } from 'express';
import { listDepartments } from '../controllers/departments.controller';
import { asyncHandler } from '../utils/http';

const router = Router();
router.get('/', asyncHandler(listDepartments));
export default router;
