import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Check, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import type { Employee, LeaveBalance, LeaveRequest } from '@/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState } from '@/components/ui/confirm-dialog';
import { ErrorPanel, LoadingPanel, PageHeader, StatusBadge } from '@/components/page';
import { formatDate } from '@/types';

const schema = z.object({
  employeeId: z.string().optional(),
  leaveTypeId: z.string().min(1, 'Choose a leave type.'),
  startDate: z.string().min(1, 'Start date is required.'),
  endDate: z.string().min(1, 'End date is required.'),
  reason: z.string().trim().min(3, 'Please give a brief reason.').max(500),
});
type Values = z.infer<typeof schema>;

export function LeavesPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isHr = user?.role === 'HR_ADMIN' || user?.role === 'HR_EXECUTIVE';
  const [statusFilter, setStatusFilter] = useState('');
  const [open, setOpen] = useState(false);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(user?.role === 'EMPLOYEE' ? user.employee?.id ?? '' : '');
  const requestsQuery = useQuery({ queryKey: ['leave-requests'], queryFn: () => api<{ requests: LeaveRequest[] }>('/leaves/requests') });
  const typesQuery = useQuery({ queryKey: ['leave-types'], queryFn: () => api<{ leaveTypes: { id: string; code: string; name: string }[] }>('/leaves/types') });
  const employeesQuery = useQuery({ queryKey: ['employees', 'leave-dropdown'], queryFn: () => api<{ employees: Employee[] }>('/employees?limit=100'), enabled: isHr });
  const employees = useMemo(() => employeesQuery.data?.employees ?? [], [employeesQuery.data?.employees]);
  useEffect(() => {
    if (!isHr) {
      setSelectedEmployeeId(user?.employee?.id ?? '');
      return;
    }
    if (employees.length && !employees.some((employee) => employee.id === selectedEmployeeId)) {
      setSelectedEmployeeId(employees[0].id);
    }
  }, [employees, isHr, selectedEmployeeId, user?.employee?.id]);
  const balancesQuery = useQuery({
    queryKey: ['leave-balances', selectedEmployeeId],
    queryFn: () => api<{ balances: LeaveBalance[] }>(`/leaves/balances${isHr ? `?employeeId=${encodeURIComponent(selectedEmployeeId)}` : ''}`),
    enabled: !isHr || Boolean(selectedEmployeeId),
  });
  const createRequest = async (values: Values) => {
    try {
      await api('/leaves/requests', { method: 'POST', body: JSON.stringify(values) });
      toast.success('Leave request submitted.');
      setOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['leave-requests'] });
      await queryClient.invalidateQueries({ queryKey: ['leave-balances'] });
    } catch (error) { toast.error(error instanceof ApiError ? error.message : 'Could not submit leave request.'); }
  };
  const review = async (request: LeaveRequest, decision: 'APPROVED' | 'REJECTED') => {
    try {
      await api(`/leaves/requests/${request.id}/decision`, { method: 'PATCH', body: JSON.stringify({ decision }) });
      toast.success(`Leave request ${decision.toLowerCase()}.`);
      await queryClient.invalidateQueries({ queryKey: ['leave-requests'] });
      await queryClient.invalidateQueries({ queryKey: ['leave-balances'] });
      await queryClient.invalidateQueries({ queryKey: ['attendance'] });
    } catch (error) { toast.error(error instanceof ApiError ? error.message : 'Could not review leave request.'); }
  };
  if (requestsQuery.isPending || (balancesQuery.isPending && (!isHr || Boolean(selectedEmployeeId))) || typesQuery.isPending || (isHr && employeesQuery.isPending)) return <LoadingPanel />;
  if (requestsQuery.isError) return <ErrorPanel message={requestsQuery.error.message} retry={() => void requestsQuery.refetch()} />;
  if (balancesQuery.isError && (!isHr || Boolean(selectedEmployeeId))) return <ErrorPanel message={balancesQuery.error.message} retry={() => void balancesQuery.refetch()} />;
  if (typesQuery.isError) return <ErrorPanel message={typesQuery.error.message} retry={() => void typesQuery.refetch()} />;
  if (isHr && employeesQuery.isError) return <ErrorPanel message={employeesQuery.error.message} retry={() => void employeesQuery.refetch()} />;
  const balances = balancesQuery.data?.balances ?? [];
  const requests = requestsQuery.data.requests.filter((item) => !statusFilter || item.status === statusFilter);
  const selectedEmployee = isHr
    ? employees.find((employee) => employee.id === selectedEmployeeId)
    : null;
  const leaveRows = (typesQuery.data?.leaveTypes ?? []).map((leaveType) => {
    const balance = balances.find((item) => item.leaveType.id === leaveType.id);
    const total = balance ? Number(balance.opening) + Number(balance.accrued) : 0;
    const used = balance ? Number(balance.used) : 0;
    return { leaveType, total, used, available: balance?.available ?? total - used };
  });
  const totalUsed = leaveRows.reduce((total, row) => total + row.used, 0);
  const totalAvailable = leaveRows.reduce((total, row) => total + row.available, 0);
  return <>
    <PageHeader title="Leave management" description="Apply for leave, track available balances, and review pending requests. Approved leave is synchronized with attendance."
      action={<Button onClick={() => setOpen(true)}><Plus size={16} />Apply for leave</Button>} />
    {isHr && <Card className="mb-5">
      <div className="border-b px-4 py-4"><h2 className="font-semibold">Select employee</h2><p className="mt-1 text-sm text-slate-500">Choose one employee to view their leave balances.</p></div>
      <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {employees.map((employee) => {
          const selected = employee.id === selectedEmployeeId;
          return <button
            key={employee.id}
            type="button"
            aria-pressed={selected}
            onClick={() => setSelectedEmployeeId(employee.id)}
            className={`rounded-lg border p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${selected ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600' : 'border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50'}`}
          >
            <span className="block font-medium text-slate-900">{employee.firstName} {employee.lastName}</span>
            <span className="mt-1 block text-xs text-slate-500">{employee.employeeCode}</span>
          </button>;
        })}
        {!employees.length && <div className="text-sm text-slate-500">No employees found.</div>}
      </CardContent>
    </Card>}
    {selectedEmployeeId && <Card className="mb-5">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b px-4 py-4">
        <div><h2 className="font-semibold">{isHr ? `${selectedEmployee?.firstName ?? ''} ${selectedEmployee?.lastName ?? ''}` : user?.employee?.name ?? 'My leave balance'}</h2><p className="mt-1 text-sm text-slate-500">{isHr ? selectedEmployee?.employeeCode : user?.employee?.employeeCode}</p></div>
        <div className="flex gap-5">
          <div><div className="text-xs text-slate-500">Total used</div><div className="font-semibold">{totalUsed.toFixed(1)} days</div></div>
          <div><div className="text-xs text-slate-500">Total available</div><div className="font-semibold">{totalAvailable.toFixed(1)} days</div></div>
        </div>
      </div>
      <CardContent className="p-0">
        <Table><TableHeader><TableRow><TableHead>Leave type</TableHead><TableHead>Total days</TableHead><TableHead>Used days</TableHead><TableHead>Available days</TableHead></TableRow></TableHeader>
          <TableBody>{leaveRows.map((row) => <TableRow key={row.leaveType.id}><TableCell className="font-medium">{row.leaveType.name}</TableCell><TableCell>{row.total.toFixed(1)}</TableCell><TableCell>{row.used.toFixed(1)}</TableCell><TableCell>{row.available.toFixed(1)}</TableCell></TableRow>)}</TableBody>
        </Table>
        {!leaveRows.length && <div className="p-4"><EmptyState>No active leave types are configured.</EmptyState></div>}
      </CardContent>
    </Card>}
    <Card>
      <div className="flex flex-wrap items-end justify-between gap-3 border-b p-4"><div><h2 className="font-semibold">Leave requests</h2><p className="mt-1 text-sm text-slate-500">{requests.length} {statusFilter ? statusFilter.toLowerCase() : 'total'} records</p></div>
        <Field label="Filter status"><Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}><option value="">All statuses</option><option value="PENDING">Pending</option><option value="APPROVED">Approved</option><option value="REJECTED">Rejected</option><option value="CANCELLED">Cancelled</option></Select></Field>
      </div>
      <CardContent className="p-0"><Table><TableHeader><TableRow><TableHead>Employee</TableHead><TableHead>Leave type</TableHead><TableHead>Dates</TableHead><TableHead>Days</TableHead><TableHead>Reason</TableHead><TableHead>Status</TableHead>{isHr && <TableHead className="text-right">Review</TableHead>}</TableRow></TableHeader>
        <TableBody>{requests.map((request) => <TableRow key={request.id}>
          <TableCell><div className="font-medium">{request.employee.firstName} {request.employee.lastName}</div><div className="text-xs text-slate-500">{request.employee.employeeCode} · {request.employee.department.name}</div></TableCell>
          <TableCell>{request.leaveType.name}</TableCell><TableCell>{formatDate(request.startDate)} – {formatDate(request.endDate)}</TableCell><TableCell>{Number(request.days).toFixed(1)}</TableCell><TableCell className="max-w-[220px] truncate" title={request.reason}>{request.reason}</TableCell><TableCell><StatusBadge value={request.status} /></TableCell>
          {isHr && <TableCell><div className="flex justify-end gap-1">{request.status === 'PENDING' ? <><Button variant="ghost" size="icon" title="Approve request" onClick={() => void review(request, 'APPROVED')}><Check size={17} className="text-emerald-700" /></Button><Button variant="ghost" size="icon" title="Reject request" onClick={() => void review(request, 'REJECTED')}><X size={17} className="text-red-600" /></Button></> : '—'}</div></TableCell>}
        </TableRow>)}</TableBody></Table>
        {!requests.length && <div className="p-4"><EmptyState>No leave requests match this status.</EmptyState></div>}
      </CardContent>
    </Card>
    <LeaveRequestDialog open={open} onOpenChange={setOpen} isHr={isHr} employees={employeesQuery.data?.employees ?? []} leaveTypes={typesQuery.data.leaveTypes} onSubmit={createRequest} />
  </>;
}

function LeaveRequestDialog({ open, onOpenChange, isHr, employees, leaveTypes, onSubmit }: {
  open: boolean; onOpenChange: (open: boolean) => void; isHr: boolean; employees: Employee[];
  leaveTypes: { id: string; code: string; name: string }[]; onSubmit: (values: Values) => Promise<void>;
}) {
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { employeeId: '', leaveTypeId: '', startDate: '', endDate: '', reason: '' } });
  return <Dialog open={open} onOpenChange={onOpenChange} title="Apply for leave" description="Weekends are excluded from leave-day calculations. Dates must be within one calendar year.">
    <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4 sm:grid-cols-2">
      {isHr && <Field label="Employee *" error={form.formState.errors.employeeId?.message} className="sm:col-span-2"><Select {...form.register('employeeId', { required: true })}><option value="">Select employee</option>{employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.employeeCode} · {employee.firstName} {employee.lastName}</option>)}</Select></Field>}
      <Field label="Leave type *" error={form.formState.errors.leaveTypeId?.message}><Select {...form.register('leaveTypeId')}><option value="">Select type</option>{leaveTypes.map((type) => <option key={type.id} value={type.id}>{type.code} · {type.name}</option>)}</Select></Field>
      <Field label="Start date *" error={form.formState.errors.startDate?.message}><Input type="date" {...form.register('startDate')} /></Field>
      <Field label="End date *" error={form.formState.errors.endDate?.message}><Input type="date" {...form.register('endDate')} /></Field>
      <Field label="Reason *" error={form.formState.errors.reason?.message} className="sm:col-span-2"><Textarea {...form.register('reason')} maxLength={500} placeholder="Briefly explain your request" /></Field>
      <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? 'Submitting…' : 'Submit request'}</Button></div>
    </form>
  </Dialog>;
}
