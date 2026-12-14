import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import path from 'node:path';
import { authenticate } from './middleware/auth';
import { errorHandler, notFound } from './middleware/errors';
import authRoutes from './routes/auth.routes';
import attendanceRoutes from './routes/attendance.routes';
import dashboardRoutes from './routes/dashboard.routes';
import departmentsRoutes from './routes/departments.routes';
import employeesRoutes from './routes/employees.routes';
import leavesRoutes from './routes/leaves.routes';
import onboardingRoutes from './routes/onboarding.routes';
import payrollRoutes from './routes/payroll.routes';
import reportsRoutes from './routes/reports.routes';
import usersRoutes from './routes/users.routes';
import { config } from './config/env';

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin: config.FRONTEND_ORIGIN, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use((req, _res, next) => {
  const cookies: Record<string, string> = {};
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const separator = part.indexOf('=');
    if (separator <= 0) continue;
    const name = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim().replace(/^"|"$/g, '');
    if (name) cookies[name] = value;
  }
  req.cookies = cookies;
  next();
});

app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'peopledesk-api' }));
app.use('/api/auth', authRoutes);
app.use('/api', authenticate);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/departments', departmentsRoutes);
app.use('/api/employees', employeesRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/leaves', leavesRoutes);
app.use('/api/payroll', payrollRoutes);
app.use('/api/onboarding', onboardingRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/users', usersRoutes);
if (config.NODE_ENV === 'production') {
  const frontendDist = path.resolve(__dirname, '../../../frontend/dist');
  app.use(express.static(frontendDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      next();
      return;
    }
    res.sendFile(path.join(frontendDist, 'index.html'), (error) => {
      if (error) next(error);
    });
  });
}
app.use(notFound);
app.use(errorHandler);

export default app;
