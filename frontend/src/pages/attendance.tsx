import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CalendarDays, CalendarPlus, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import type { Attendance, Department, Employee } from '@/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ErrorPanel, LoadingPanel, Metric, PageHeader, Pagination, StatusBadge } from '@/components/page';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { formatDate } from '@/types';

const schema = z.object({
  employeeId: z.string().min(1, 'Select an employee.'),
  date: z.string().min(1, 'Date is required.'),
  status: z.enum(['PRESENT', 'ABSENT', 'LEAVE', 'WEEKLY_OFF']),
  shiftStart: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time.'),
  checkIn: z.string().optional(),
  checkOut: z.string().optional(),
  notes: z.string().max(500).optional(),
}).superRefine((item, ctx) => {
  if (item.status === 'PRESENT' && item.checkIn && item.checkOut && item.checkOut < item.checkIn) {
    ctx.addIssue({ code: 'custom', message: 'Check-out must be after check-in.', path: ['checkOut'] });
  }
});
const holidaySchema = z.object({
  date: z.string().date('Select a valid holiday date.'),
  name: z.string().trim().min(2, 'Enter a holiday name.').max(100),
});
type Values = z.infer<typeof schema>;
type HolidayValues = z.infer<typeof holidaySchema>;
interface CompanyHoliday { id: string; date: string; name: string }
const today = new Date().toISOString().slice(0, 10);
const monthNow = today.slice(0, 7);
const dayRange = (month: string) => {
  const [year, value] = month.split('-').map(Number);
  return { start: `${month}-01`, end: new Date(Date.UTC(year, value, 0)).toISOString().slice(0, 10) };
};
const emptyValues: Values = { employeeId: '', date: today, status: 'PRESENT', shiftStart: '09:00', checkIn: '', checkOut: '', notes: '' };

export function AttendancePage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canEdit = user?.role === 'HR_ADMIN' || user?.role === 'HR_EXECUTIVE';
  const [month, setMonth] = useState(monthNow);
  const [employeeId, setEmployeeId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [summaryPage, setSummaryPage] = useState(1);
  const [registerPage, setRegisterPage] = useState(1);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Attendance | null>(null);
  const [holidaysOpen, setHolidaysOpen] = useState(false);
  const [holidayToDelete, setHolidayToDelete] = useState<CompanyHoliday | null>(null);
  const range = dayRange(month);
  const holidayYear = Number(month.slice(0, 4));
  const departmentsQuery = useQuery({ queryKey: ['departments'], queryFn: () => api<{ departments: Department[] }>('/departments') });
  const employeesQuery = useQuery({
    queryKey: ['employees', 'attendance-dropdown'],
    queryFn: () => api<{ employees: Employee[] }>('/employees?limit=100'),
    enabled: canEdit,
  });
  const attendanceQuery = useQuery({
    queryKey: ['attendance', month, employeeId],
    queryFn: () => api<{ attendance: Attendance[] }>(`/attendance?startDate=${range.start}&endDate=${range.end}${employeeId ? `&employeeId=${encodeURIComponent(employeeId)}` : ''}`),
  });
  const summaryQuery = useQuery({
    queryKey: ['attendance-summary', month, employeeId, departmentId],
    queryFn: () => api<{ summary: { employeeId: string; employeeCode: string; name: string; department: string; scheduled: number; present: number; absent: number; leave: number; weeklyOff: number; holidays: number; lateArrivals: number; attendancePercentage: number; unmarked: number }[] }>(
      `/attendance/summary?month=${month}${employeeId ? `&employeeId=${encodeURIComponent(employeeId)}` : ''}${departmentId ? `&departmentId=${encodeURIComponent(departmentId)}` : ''}`,
    ),
  });
  const holidaysQuery = useQuery({
    queryKey: ['company-holidays', holidayYear],
    queryFn: () => api<{ holidays: CompanyHoliday[] }>(`/attendance/holidays?year=${holidayYear}`),
  });
  const submitRecord = async (values: Values) => {
    const body = JSON.stringify({ ...values, checkIn: values.checkIn || null, checkOut: values.checkOut || null, notes: values.notes || null });
    try {
      if (editing) await api(`/attendance/${editing.id}`, { method: 'PATCH', body });
      else await api('/attendance', { method: 'POST', body });
      toast.success(editing ? 'Attendance record updated.' : 'Attendance recorded.');
      setDialogOpen(false);
      setEditing(null);
      await queryClient.invalidateQueries({ queryKey: ['attendance'] });
      await queryClient.invalidateQueries({ queryKey: ['attendance-summary'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not save attendance.');
    }
  };
  const saveHoliday = async (values: HolidayValues): Promise<boolean> => {
    try {
      await api('/attendance/holidays', { method: 'POST', body: JSON.stringify(values) });
      toast.success('Company holiday added.');
      await queryClient.invalidateQueries({ queryKey: ['company-holidays'] });
      await queryClient.invalidateQueries({ queryKey: ['attendance-summary'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      return true;
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not add company holiday.');
      return false;
    }
  };
  const deleteHoliday = async () => {
    if (!holidayToDelete) return;
    try {
      await api(`/attendance/holidays/${holidayToDelete.id}`, { method: 'DELETE' });
      toast.success('Company holiday removed.');
      setHolidayToDelete(null);
      await queryClient.invalidateQueries({ queryKey: ['company-holidays'] });
      await queryClient.invalidateQueries({ queryKey: ['attendance-summary'] });
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not remove company holiday.');
    }
  };

  if (attendanceQuery.isPending || summaryQuery.isPending || departmentsQuery.isPending || holidaysQuery.isPending || (canEdit && employeesQuery.isPending)) return <LoadingPanel />;
  if (attendanceQuery.isError) return <ErrorPanel message={attendanceQuery.error.message} retry={() => void attendanceQuery.refetch()} />;
  if (summaryQuery.isError) return <ErrorPanel message={summaryQuery.error.message} retry={() => void summaryQuery.refetch()} />;
  if (departmentsQuery.isError) return <ErrorPanel message={departmentsQuery.error.message} retry={() => void departmentsQuery.refetch()} />;
  if (holidaysQuery.isError) return <ErrorPanel message={holidaysQuery.error.message} retry={() => void holidaysQuery.refetch()} />;
  if (canEdit && employeesQuery.isError) return <ErrorPanel message={employeesQuery.error.message} retry={() => void employeesQuery.refetch()} />;

  const selectedDepartment = departmentsQuery.data.departments.find((department) => department.id === departmentId);
  const rows = attendanceQuery.data.attendance.filter((record) => !departmentId || record.employee.department.name === selectedDepartment?.name);
  const summary = summaryQuery.data.summary.filter((row) => !departmentId || row.department === selectedDepartment?.name);
  const pageSize = 20;
  const visibleSummary = summary.slice((summaryPage - 1) * pageSize, summaryPage * pageSize);
  const visibleRows = rows.slice((registerPage - 1) * pageSize, registerPage * pageSize);
  const totals = summary.reduce((result, item) => ({
    present: result.present + item.present, absent: result.absent + item.absent,
    late: result.late + item.lateArrivals, working: result.working + item.scheduled,
  }), { present: 0, absent: 0, late: 0, working: 0 });

  return <>
    <PageHeader title="Attendance management" description="Record daily status and time punches, review monthly attendance, and identify late arrivals or absenteeism."
      action={canEdit ? <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setHolidaysOpen(true)}><CalendarDays size={16} />Company holidays</Button><Button onClick={() => { setEditing(null); setDialogOpen(true); }}><CalendarPlus size={16} />Record attendance</Button></div> : undefined} />
    <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Metric label="Present days" value={totals.present} note={`of ${totals.working} scheduled days, excluding holidays`} icon={<span className="font-bold">P</span>} />
      <Metric label="Absent days" value={totals.absent} note="Recorded absences" icon={<span className="font-bold">A</span>} />
      <Metric label="Late arrivals" value={totals.late} note="Check-in after scheduled shift" icon={<span className="font-bold">L</span>} />
      <Metric label="Employees summarized" value={summary.length} note={`Monthly register · ${month}`} icon={<span className="font-bold">#</span>} />
    </div>
    <Card>
      <div className="flex flex-col gap-3 border-b p-4 md:flex-row md:items-end">
        <Field label="Month"><Input type="month" value={month} onChange={(e) => { setMonth(e.target.value || monthNow); setSummaryPage(1); setRegisterPage(1); }} /></Field>
        {canEdit && <Field label="Employee"><Select value={employeeId} onChange={(e) => { setEmployeeId(e.target.value); setSummaryPage(1); setRegisterPage(1); }}><option value="">All employees</option>{employeesQuery.data?.employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.employeeCode} · {employee.firstName} {employee.lastName}</option>)}</Select></Field>}
        <Field label="Department"><Select value={departmentId} onChange={(e) => { setDepartmentId(e.target.value); setSummaryPage(1); setRegisterPage(1); }}><option value="">All departments</option>{departmentsQuery.data.departments.map((dept) => <option key={dept.id} value={dept.id}>{dept.name}</option>)}</Select></Field>
      </div>
      <div className="border-b px-4 pt-4"><h2 className="font-semibold">Monthly attendance summary</h2><p className="mt-1 text-sm text-slate-500">Attendance percentage = present scheduled days / scheduled weekdays after company holidays and approved leave are excluded.</p></div>
      <CardContent className="p-0">
        <Table><TableHeader><TableRow><TableHead>Employee</TableHead><TableHead>Department</TableHead><TableHead>Scheduled</TableHead><TableHead>Holidays</TableHead><TableHead>Present</TableHead><TableHead>Absent</TableHead><TableHead>Leave / off</TableHead><TableHead>Late</TableHead><TableHead>Attendance</TableHead></TableRow></TableHeader>
          <TableBody>{visibleSummary.map((row) => <TableRow key={row.employeeId}>
            <TableCell><div className="font-medium">{row.name}</div><div className="text-xs text-slate-500">{row.employeeCode}</div></TableCell><TableCell>{row.department}</TableCell><TableCell>{row.scheduled}</TableCell><TableCell>{row.holidays}</TableCell><TableCell>{row.present}</TableCell><TableCell>{row.absent}</TableCell><TableCell>{row.leave} / {row.weeklyOff}</TableCell><TableCell>{row.lateArrivals}</TableCell><TableCell><span className={row.attendancePercentage < 75 ? 'font-semibold text-red-600' : 'font-semibold text-emerald-700'}>{row.attendancePercentage.toFixed(2)}%</span></TableCell>
          </TableRow>)}</TableBody>
        </Table>
        {summary.length === 0 && <div className="py-8 text-center text-sm text-slate-500">No attendance summary for this month.</div>}
        <Pagination page={summaryPage} pages={Math.max(1, Math.ceil(summary.length / pageSize))} onChange={setSummaryPage} />
      </CardContent>
    </Card>
    <Card className="mt-5">
      <div className="border-b px-4 py-4"><h2 className="font-semibold">Daily attendance register</h2><p className="mt-1 text-sm text-slate-500">{rows.length} marked entries in {month}</p></div>
      <CardContent className="p-0">
        <Table><TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Employee</TableHead><TableHead>Department</TableHead><TableHead>Status</TableHead><TableHead>Check-in</TableHead><TableHead>Check-out</TableHead><TableHead>Late</TableHead>{canEdit && <TableHead className="text-right">Actions</TableHead>}</TableRow></TableHeader>
          <TableBody>{visibleRows.map((record) => <TableRow key={record.id}>
            <TableCell>{formatDate(record.date)}</TableCell><TableCell><div className="font-medium">{record.employee.firstName} {record.employee.lastName}</div><div className="text-xs text-slate-500">{record.employee.employeeCode}</div></TableCell><TableCell>{record.employee.department.name}</TableCell><TableCell><StatusBadge value={record.status} /></TableCell><TableCell>{record.checkIn ? record.checkIn.slice(11, 16) : '—'}</TableCell><TableCell>{record.checkOut ? record.checkOut.slice(11, 16) : '—'}</TableCell><TableCell>{record.lateMinutes ? `${record.lateMinutes} min` : '—'}</TableCell>
            {canEdit && <TableCell className="text-right"><Button variant="ghost" size="icon" title="Edit attendance" onClick={() => { setEditing(record); setDialogOpen(true); }}><Pencil size={15} /></Button></TableCell>}
          </TableRow>)}</TableBody>
        </Table>
        {rows.length === 0 && <div className="py-8 text-center text-sm text-slate-500">No entries have been marked in this month.</div>}
        <Pagination page={registerPage} pages={Math.max(1, Math.ceil(rows.length / pageSize))} onChange={setRegisterPage} />
      </CardContent>
    </Card>
    {canEdit && <AttendanceDialog open={dialogOpen} onOpenChange={setDialogOpen} editing={editing} employees={employeesQuery.data?.employees ?? []} onSubmit={submitRecord} />}
    {canEdit && <HolidayDialog open={holidaysOpen} onOpenChange={setHolidaysOpen} year={holidayYear} holidays={holidaysQuery.data.holidays} onSubmit={saveHoliday} onDelete={setHolidayToDelete} />}
    <ConfirmDialog open={Boolean(holidayToDelete)} onOpenChange={(open) => { if (!open) setHolidayToDelete(null); }} title="Remove company holiday?" description={holidayToDelete ? `Remove ${holidayToDelete.name} on ${formatDate(holidayToDelete.date)} from the company-wide calendar?` : ''} confirmLabel="Remove holiday" onConfirm={() => void deleteHoliday()} />
  </>;
}

function HolidayDialog({ open, onOpenChange, year, holidays, onSubmit, onDelete }: {
  open: boolean; onOpenChange: (open: boolean) => void; year: number; holidays: CompanyHoliday[];
  onSubmit: (values: HolidayValues) => Promise<boolean>; onDelete: (holiday: CompanyHoliday) => void;
}) {
  const form = useForm<HolidayValues>({
    resolver: zodResolver(holidaySchema),
    defaultValues: { date: `${year}-01-01`, name: '' },
  });
  const { reset } = form;
  useEffect(() => { if (open) reset({ date: `${year}-01-01`, name: '' }); }, [open, year, reset]);
  return <Dialog open={open} onOpenChange={onOpenChange} title={`Company-wide holidays · ${year}`} description="Weekday holidays are excluded from attendance and leave working-day calculations.">
    <form onSubmit={form.handleSubmit(async (values) => { if (await onSubmit(values)) reset({ date: `${year}-01-01`, name: '' }); })} className="grid gap-3 sm:grid-cols-[1fr_1.5fr_auto] sm:items-end">
      <Field label="Date *" error={form.formState.errors.date?.message}><Input type="date" {...form.register('date')} /></Field>
      <Field label="Holiday name *" error={form.formState.errors.name?.message}><Input maxLength={100} {...form.register('name')} /></Field>
      <Button type="submit" disabled={form.formState.isSubmitting}>Add holiday</Button>
    </form>
    <div className="mt-5 max-h-64 overflow-y-auto rounded-lg border">
      {holidays.length ? holidays.map((holiday) => <div key={holiday.id} className="flex items-center justify-between border-b px-3 py-2 last:border-b-0">
        <div><div className="text-sm font-medium">{holiday.name}</div><div className="text-xs text-slate-500">{formatDate(holiday.date)}</div></div>
        <Button type="button" variant="ghost" size="icon" title={`Remove ${holiday.name}`} onClick={() => onDelete(holiday)}><Trash2 size={15} /></Button>
      </div>) : <div className="p-4 text-center text-sm text-slate-500">No holidays configured for {year}.</div>}
    </div>
  </Dialog>;
}

function AttendanceDialog({
  open, onOpenChange, editing, employees, onSubmit,
}: { open: boolean; onOpenChange: (open: boolean) => void; editing: Attendance | null; employees: Employee[]; onSubmit: (values: Values) => Promise<void> }) {
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: emptyValues });
  const { reset } = form;
  const status = form.watch('status');
  useEffect(() => { if (!open) return; if (editing) reset({
    employeeId: editing.employee.id, date: editing.date.slice(0, 10), status: editing.status,
    shiftStart: editing.shiftStart?.slice(11, 16) || '09:00',
    checkIn: editing.checkIn?.slice(11, 16) || '', checkOut: editing.checkOut?.slice(11, 16) || '', notes: editing.notes ?? '',
  }); else reset(emptyValues); }, [open, editing, reset]);
  return <Dialog open={open} onOpenChange={onOpenChange} title={editing ? 'Edit attendance entry' : 'Record attendance'} description="Duplicate employee/date entries are prevented by the database.">
    <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4 sm:grid-cols-2">
      <Field label="Employee *" error={form.formState.errors.employeeId?.message} className="sm:col-span-2"><Select {...form.register('employeeId')} disabled={Boolean(editing)}><option value="">Select an employee</option>{employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.employeeCode} · {employee.firstName} {employee.lastName}</option>)}</Select></Field>
      <Field label="Date *" error={form.formState.errors.date?.message}><Input type="date" {...form.register('date')} /></Field>
      <Field label="Status *" error={form.formState.errors.status?.message}><Select {...form.register('status')}><option value="PRESENT">Present</option><option value="ABSENT">Absent</option><option value="LEAVE">Leave</option><option value="WEEKLY_OFF">Weekly off</option></Select></Field>
      <Field label="Shift starts" error={form.formState.errors.shiftStart?.message}><Input type="time" {...form.register('shiftStart')} /></Field>
      <Field label="Check-in" error={form.formState.errors.checkIn?.message}><Input type="time" disabled={status !== 'PRESENT'} {...form.register('checkIn')} /></Field>
      <Field label="Check-out" error={form.formState.errors.checkOut?.message}><Input type="time" disabled={status !== 'PRESENT'} {...form.register('checkOut')} /></Field>
      <Field label="Notes" className="sm:col-span-2"><Textarea {...form.register('notes')} maxLength={500} /></Field>
      <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? 'Saving…' : 'Save attendance'}</Button></div>
    </form>
  </Dialog>;
}
