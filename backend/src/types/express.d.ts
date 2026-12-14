import type { UserRole } from '@prisma/client';

declare global {
  namespace Express {
    interface Request {
      cookies?: Record<string, string>;
      user?: {
        id: string;
        email: string;
        role: UserRole;
        employeeId: string | null;
      };
    }
  }
}

export {};
