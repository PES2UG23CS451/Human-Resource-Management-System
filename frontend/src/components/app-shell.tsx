import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  BarChart3, CalendarCheck2, ClipboardList, CreditCard, LayoutDashboard,
  LogOut, Shield, Users, UserRound, UserPlus,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import type { UserRole } from '@/types';

const navigation: { to: string; label: string; icon: typeof LayoutDashboard; roles: UserRole[] }[] = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['HR_ADMIN', 'HR_EXECUTIVE', 'EMPLOYEE'] },
  { to: '/employees', label: 'Employees', icon: Users, roles: ['HR_ADMIN', 'HR_EXECUTIVE'] },
  { to: '/attendance', label: 'Attendance', icon: CalendarCheck2, roles: ['HR_ADMIN', 'HR_EXECUTIVE'] },
  { to: '/leaves', label: 'Leave management', icon: ClipboardList, roles: ['HR_ADMIN', 'HR_EXECUTIVE', 'EMPLOYEE'] },
  { to: '/payroll', label: 'Payroll', icon: CreditCard, roles: ['HR_ADMIN', 'EMPLOYEE'] },
  { to: '/onboarding', label: 'Onboarding', icon: UserPlus, roles: ['HR_ADMIN', 'HR_EXECUTIVE', 'EMPLOYEE'] },
  { to: '/reports', label: 'Reports', icon: BarChart3, roles: ['HR_ADMIN', 'HR_EXECUTIVE'] },
  { to: '/users', label: 'User access', icon: Shield, roles: ['HR_ADMIN'] },
];

const pageTitles: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/employees': 'Employee management',
  '/attendance': 'Attendance',
  '/leaves': 'Leave management',
  '/payroll': 'Payroll',
  '/onboarding': 'Onboarding',
  '/reports': 'HR reports',
  '/users': 'User access',
};

export function AppShell() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [signOutOpen, setSignOutOpen] = useState(false);
  const visibleNavigation = navigation.filter((item) => item.roles.includes(user?.role ?? 'EMPLOYEE'));
  const name = user?.employee?.name ?? user?.email ?? 'HR User';

  return <div className="min-h-screen md:grid md:grid-cols-[244px_minmax(0,1fr)]">
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[244px] flex-col bg-[#12233f] px-4 py-5 text-slate-200 md:flex">
      <div className="mb-9 flex items-center gap-3 px-2">
        <div className="grid h-10 w-10 place-items-center rounded-xl bg-blue-500 text-lg font-bold text-white">P</div>
        <div><div className="font-semibold text-white">PeopleDesk</div><div className="text-xs text-slate-400">Human resources</div></div>
      </div>
      <div className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[.15em] text-slate-500">Workspace</div>
      <nav className="grid gap-1">
        {visibleNavigation.map((item) => {
          const Icon = item.icon;
          return <NavLink key={item.to} to={item.to} className={({ isActive }) =>
            `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition ${isActive ? 'bg-[#294676] text-white shadow-sm' : 'text-slate-300 hover:bg-[#1d3458] hover:text-white'}`}>
            <Icon size={18} strokeWidth={1.8} /><span>{item.label}</span>
          </NavLink>;
        })}
      </nav>
      <div className="mt-auto rounded-lg border border-slate-700/70 bg-slate-900/20 p-3 text-xs leading-5 text-slate-400">
        Company HRMS · centralized records<br />Use authorized company data only.
      </div>
    </aside>
    <div className="min-w-0 md:col-start-2">
      <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b bg-white/95 px-4 backdrop-blur md:px-8">
        <div className="text-sm text-slate-500">Workspace <span className="px-1 text-slate-300">/</span><strong className="font-semibold text-slate-800">{pageTitles[location.pathname] ?? 'PeopleDesk'}</strong></div>
        <div className="flex items-center gap-3">
          <div className="hidden text-right sm:block"><div className="text-sm font-semibold text-slate-800">{name}</div><div className="text-xs text-slate-500">{roleLabel(user?.role)}</div></div>
          <div className="grid h-9 w-9 place-items-center rounded-full bg-blue-50 text-sm font-bold text-blue-700"><UserRound size={17} /></div>
          <Button variant="ghost" size="icon" aria-label="Sign out" title="Sign out" onClick={() => setSignOutOpen(true)}><LogOut size={17} /></Button>
        </div>
      </header>
      <main className="mx-auto max-w-[1500px] px-4 py-7 pb-24 md:px-8 md:pb-10"><Outlet /></main>
    </div>
    <nav aria-label="Mobile navigation" className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t bg-white px-1 md:hidden">
      {visibleNavigation.slice(0, 5).map((item) => {
        const Icon = item.icon;
        return <NavLink key={item.to} to={item.to} aria-label={item.label} className={({ isActive }) =>
          `grid min-w-0 flex-1 justify-items-center gap-1 px-1 py-2 text-[10px] ${isActive ? 'text-blue-700' : 'text-slate-500'}`}>
          <Icon size={18} /><span className="max-w-full truncate">{item.label}</span>
        </NavLink>;
      })}
    </nav>
    <ConfirmDialog
      open={signOutOpen}
      onOpenChange={setSignOutOpen}
      title="Sign out?"
      description="Are you sure you want to sign out of PeopleDesk?"
      confirmLabel="Sign out"
      onConfirm={() => void logout()}
    />
  </div>;
}

function roleLabel(role?: UserRole): string {
  if (role === 'HR_ADMIN') return 'HR Admin';
  if (role === 'HR_EXECUTIVE') return 'HR Executive';
  return 'Employee';
}
