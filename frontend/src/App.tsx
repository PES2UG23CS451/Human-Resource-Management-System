import { Navigate, Route, Routes } from 'react-router-dom';
import { lazy, Suspense } from 'react';
import { useAuth } from '@/lib/auth-context';
import { LoadingScreen } from '@/components/loading-screen';

const AppShell = lazy(() => import('@/components/app-shell').then((module) => ({ default: module.AppShell })));
const LoginPage = lazy(() => import('@/pages/login').then((module) => ({ default: module.LoginPage })));
const DashboardPage = lazy(() => import('@/pages/dashboard').then((module) => ({ default: module.DashboardPage })));
const EmployeesPage = lazy(() => import('@/pages/employees').then((module) => ({ default: module.EmployeesPage })));
const AttendancePage = lazy(() => import('@/pages/attendance').then((module) => ({ default: module.AttendancePage })));
const LeavesPage = lazy(() => import('@/pages/leaves').then((module) => ({ default: module.LeavesPage })));
const PayrollPage = lazy(() => import('@/pages/payroll').then((module) => ({ default: module.PayrollPage })));
const OnboardingPage = lazy(() => import('@/pages/onboarding').then((module) => ({ default: module.OnboardingPage })));
const ReportsPage = lazy(() => import('@/pages/reports').then((module) => ({ default: module.ReportsPage })));
const UsersPage = lazy(() => import('@/pages/users').then((module) => ({ default: module.UsersPage })));

function Protected({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  return user ? <>{children}</> : <Navigate to="/login" replace />;
}

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  return <Navigate to={user ? '/dashboard' : '/login'} replace />;
}

export default function App() {
  return (
    <Suspense fallback={<LoadingScreen />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<HomeRedirect />} />
        <Route path="/" element={<Protected><AppShell /></Protected>}>
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="employees" element={<EmployeesPage />} />
          <Route path="attendance" element={<AttendancePage />} />
          <Route path="leaves" element={<LeavesPage />} />
          <Route path="payroll" element={<PayrollPage />} />
          <Route path="onboarding" element={<OnboardingPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="users" element={<UsersPage />} />
        </Route>
        <Route path="*" element={<HomeRedirect />} />
      </Routes>
    </Suspense>
  );
}
