import { useQuery } from '@tanstack/react-query';
import { Activity, CalendarCheck2, Clock3, IndianRupee, UserCheck, Users } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Link } from 'react-router-dom';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/confirm-dialog';
import { ErrorPanel, LoadingPanel, Metric, PageHeader, StatusBadge } from '@/components/page';
import { formatDate, formatMoney } from '@/types';

interface ActivityItem { id: string; action: string; entity: string; createdAt: string; actor?: { email: string; role: string } | null }
interface HrDashboard {
  totalEmployees: number;
  activeEmployees: number;
  departmentCounts: { department: string; count: number }[];
  today: { date: string; present: number; absent: number; leave: number; weeklyOff: number; records: { id: string; status: string; employee: { employeeCode: string; firstName: string; lastName: string; department: { name: string } } }[] };
  pendingLeaveRequests: number;
  payroll?: { gross: number; net: number; records: number; status: string };
  recentActivities: ActivityItem[];
}
interface EmployeeDashboard {
  employee: { employeeCode: string; firstName: string; lastName: string; department: { name: string }; designation: { name: string } };
  todayAttendance: { status: string; checkIn: string | null; checkOut: string | null } | null;
  leaveBalances: { id: string; leaveType: { name: string }; available: number }[];
  recentLeaveRequests: { id: string; status: string; leaveType: { name: string }; startDate: string; days: string }[];
  recentPayslips: { id: string; period: { year: number; month: number }; net: string; currency: string }[];
}

export function DashboardPage() {
  const { user } = useAuth();
  const query = useQuery({ queryKey: ['dashboard'], queryFn: () => api<HrDashboard | EmployeeDashboard>('/dashboard') });
  if (query.isPending) return <LoadingPanel />;
  if (query.isError) return <ErrorPanel message={query.error.message} retry={() => void query.refetch()} />;
  return user?.role === 'EMPLOYEE'
    ? <EmployeeDashboardView data={query.data as EmployeeDashboard} />
    : <HrDashboardView data={query.data as HrDashboard} />;
}

function HrDashboardView({ data }: { data: HrDashboard }) {
  return <>
    <PageHeader title="Good morning, HR team" description="A live overview of people operations, attendance, pending approvals, and payroll processing." action={<Link to="/reports"><Button variant="outline">View reports</Button></Link>} />
    <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Metric label="Total employees" value={data.totalEmployees} note={`${data.activeEmployees} currently active`} icon={<Users size={19} />} />
      <Metric label="Present today" value={data.today.present} note={`${data.today.absent} absent · ${data.today.leave} on leave`} icon={<UserCheck size={19} />} />
      <Metric label="Pending leave requests" value={data.pendingLeaveRequests} note="Awaiting HR decision" icon={<Clock3 size={19} />} />
      {data.payroll && <Metric label="Monthly net payroll" value={formatMoney(data.payroll.net)} note={`${data.payroll.records} payroll records · ${data.payroll.status.replace(/_/g, ' ')}`} icon={<IndianRupee size={19} />} />}
    </div>
    <div className="grid gap-5 xl:grid-cols-[1.25fr_.75fr]">
      <Card>
        <CardHeader className="flex-row items-center justify-between"><div><CardTitle>Employees by department</CardTitle><p className="mt-1 text-sm text-slate-500">Active employee distribution</p></div><Badge className="border border-slate-200 bg-white">{data.departmentCounts.length} departments</Badge></CardHeader>
        <CardContent className="h-[290px]">
          {data.departmentCounts.length ? <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.departmentCounts} margin={{ top: 10, right: 12, left: -18, bottom: 8 }}>
              <CartesianGrid stroke="#e9eef5" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="department" tick={{ fontSize: 11, fill: '#64748b' }} interval={0} angle={-15} textAnchor="end" height={55} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
              <Tooltip />
              <Bar dataKey="count" name="Employees" fill="#3569d4" radius={[5, 5, 0, 0]} />
            </BarChart>
          </ResponsiveContainer> : <EmptyState>No active departments.</EmptyState>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Today’s attendance</CardTitle><p className="mt-1 text-sm text-slate-500">{formatDate(data.today.date)}</p></CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-lg bg-emerald-50 p-3"><div className="text-xs text-emerald-700">Present</div><div className="mt-1 text-xl font-bold text-emerald-800">{data.today.present}</div></div>
            <div className="rounded-lg bg-red-50 p-3"><div className="text-xs text-red-700">Absent</div><div className="mt-1 text-xl font-bold text-red-800">{data.today.absent}</div></div>
            <div className="rounded-lg bg-blue-50 p-3"><div className="text-xs text-blue-700">Leave</div><div className="mt-1 text-xl font-bold text-blue-800">{data.today.leave}</div></div>
          </div>
          {data.today.records.length ? <div className="max-h-48 divide-y overflow-auto">
            {data.today.records.slice(0, 7).map((record) => <div key={record.id} className="flex items-center justify-between py-2 text-sm"><div><div className="font-medium">{record.employee.firstName} {record.employee.lastName}</div><div className="text-xs text-slate-500">{record.employee.department.name}</div></div><StatusBadge value={record.status} /></div>)}
          </div> : <EmptyState>No attendance entries yet today.</EmptyState>}
          <Link to="/attendance"><Button variant="outline" size="sm" className="w-full">Open attendance register</Button></Link>
        </CardContent>
      </Card>
      <Card className="xl:col-span-2">
        <CardHeader><CardTitle>Recent HR activity</CardTitle><p className="mt-1 text-sm text-slate-500">Latest auditable changes in the HRMS.</p></CardHeader>
        <CardContent>
          {data.recentActivities.length ? <div className="divide-y">
            {data.recentActivities.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="flex items-center gap-3"><div className="grid h-8 w-8 place-items-center rounded-full bg-slate-100 text-slate-600"><Activity size={15} /></div><div><div className="text-sm font-medium">{item.action.replace(/_/g, ' ')} · {item.entity}</div><div className="text-xs text-slate-500">{item.actor?.email ?? 'System'} · {item.actor?.role?.replace(/_/g, ' ') ?? ''}</div></div></div>
              <span className="text-xs text-slate-500">{new Date(item.createdAt).toLocaleString()}</span>
            </div>)}
          </div> : <EmptyState>No recent changes have been recorded.</EmptyState>}
        </CardContent>
      </Card>
    </div>
  </>;
}

function EmployeeDashboardView({ data }: { data: EmployeeDashboard }) {
  return <>
    <PageHeader title={`Welcome, ${data.employee.firstName}`} description={`${data.employee.designation.name} · ${data.employee.department.name} · ${data.employee.employeeCode}`} />
    <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <Metric label="Today’s attendance" value={data.todayAttendance?.status ?? 'Not marked'} note={data.todayAttendance?.checkIn ? `Check in ${data.todayAttendance.checkIn.slice(11, 16)}` : 'Contact HR for corrections'} icon={<CalendarCheck2 size={19} />} />
      <Metric label="Leave balances" value={data.leaveBalances.length} note="Available leave categories" icon={<Clock3 size={19} />} />
      <Metric label="Payslips available" value={data.recentPayslips.length} note="Only your own payroll records" icon={<IndianRupee size={19} />} />
    </div>
    <div className="grid gap-5 lg:grid-cols-2">
      <Card><CardHeader><CardTitle>My leave balance</CardTitle></CardHeader><CardContent className="divide-y">
        {data.leaveBalances.map((balance) => <div key={balance.id} className="flex justify-between py-3 text-sm"><span>{balance.leaveType.name}</span><strong>{balance.available.toFixed(1)} days</strong></div>)}
      </CardContent></Card>
      <Card><CardHeader><CardTitle>Recent leave requests</CardTitle></CardHeader><CardContent className="divide-y">
        {data.recentLeaveRequests.length ? data.recentLeaveRequests.map((item) => <div key={item.id} className="flex items-center justify-between gap-3 py-3 text-sm"><span>{item.leaveType.name} · {formatDate(item.startDate)}</span><StatusBadge value={item.status} /></div>) : <EmptyState>You have no leave requests yet.</EmptyState>}
        <Link to="/leaves"><Button variant="outline" className="mt-3 w-full">Apply for leave</Button></Link>
      </CardContent></Card>
    </div>
  </>;
}
