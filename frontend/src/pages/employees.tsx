import { useEffect, useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, UserPlus, Pencil, Eye, UserMinus } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import type { Department, Employee } from '@/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyTable, ErrorPanel, LoadingPanel, PageHeader, Pagination, StatusBadge } from '@/components/page';

const employeeSchema = z.object({
  employeeCode: z.string().trim().min(2, 'Employee ID is required.').max(32),
  firstName: z.string().trim().min(1, 'First name is required.').max(80),
  lastName: z.string().trim().min(1, 'Last name is required.').max(80),
  email: z.string().email('Enter a valid email address.'),
  phone: z.string().trim().min(5, 'Enter a valid phone number.').max(32),
  departmentId: z.string().min(1, 'Select a department.'),
  designationId: z.string().min(1, 'Select a designation.'),
  joiningDate: z.string().min(1, 'Joining date is required.'),
  status: z.enum(['ACTIVE', 'ON_LEAVE', 'EXITED']),
  exitDate: z.string().optional(),
  address: z.string().max(500).optional(),
  emergencyContact: z.string().max(120).optional(),
}).superRefine((value, ctx) => {
  if (value.status === 'EXITED' && !value.exitDate) {
    ctx.addIssue({ code: 'custom', message: 'Exit date is required for an exited employee.', path: ['exitDate'] });
  }
});
type EmployeeValues = z.infer<typeof employeeSchema>;

const blankEmployee: EmployeeValues = {
  employeeCode: '', firstName: '', lastName: '', email: '', phone: '',
  departmentId: '', designationId: '', joiningDate: new Date().toISOString().slice(0, 10),
  status: 'ACTIVE', exitDate: '', address: '', emergencyContact: '',
};

export function EmployeesPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [viewing, setViewing] = useState<Employee | null>(null);
  const [deactivating, setDeactivating] = useState<Employee | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const departmentsQuery = useQuery({ queryKey: ['departments'], queryFn: () => api<{ departments: Department[] }>('/departments') });
  const employeesQuery = useQuery({
    queryKey: ['employees', search, departmentId, status, page],
    queryFn: () => api<{ employees: Employee[]; pagination: { page: number; pages: number; total: number } }>(
      `/employees?search=${encodeURIComponent(search)}&departmentId=${encodeURIComponent(departmentId)}&status=${encodeURIComponent(status)}&page=${page}&limit=10`,
    ),
  });
  const departments = departmentsQuery.data?.departments ?? [];
  const employees = employeesQuery.data?.employees ?? [];
  const canEdit = user?.role === 'HR_ADMIN' || user?.role === 'HR_EXECUTIVE';
  const canDeactivate = user?.role === 'HR_ADMIN';

  const saveEmployee = async (values: EmployeeValues) => {
    try {
      const payload = { ...values, exitDate: values.exitDate || null };
      if (editing) await api(`/employees/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
      else await api('/employees', { method: 'POST', body: JSON.stringify(payload) });
      toast.success(editing ? 'Employee updated.' : 'Employee created.');
      setDialogOpen(false);
      setEditing(null);
      await queryClient.invalidateQueries({ queryKey: ['employees'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not save employee.');
    }
  };
  const deactivate = async () => {
    if (!deactivating) return;
    try {
      await api(`/employees/${deactivating.id}`, { method: 'DELETE' });
      toast.success(`${deactivating.employeeCode} deactivated.`);
      await queryClient.invalidateQueries({ queryKey: ['employees'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not deactivate employee.');
    } finally { setDeactivating(null); }
  };

  const openNew = () => { setEditing(null); setDialogOpen(true); };
  const openEdit = (employee: Employee) => { setEditing(employee); setDialogOpen(true); };

  if (!canEdit) return <ErrorPanel message="Employee directory access is restricted to HR Admin and HR Executive accounts." />;
  if (employeesQuery.isPending || departmentsQuery.isPending) return <LoadingPanel />;
  if (employeesQuery.isError) return <ErrorPanel message={employeesQuery.error.message} retry={() => void employeesQuery.refetch()} />;
  if (departmentsQuery.isError) return <ErrorPanel message={departmentsQuery.error.message} retry={() => void departmentsQuery.refetch()} />;

  return <>
    <PageHeader title="Employee management" description="Maintain the employee master, organize teams by department, and keep status and joining details current."
      action={<Button onClick={openNew}><UserPlus size={16} />Add employee</Button>} />
    <Card>
      <div className="flex flex-col gap-3 border-b p-4 lg:flex-row lg:items-end">
        <Field label="Search" className="min-w-[220px] flex-1"><div className="relative"><Search className="absolute left-3 top-2.5 text-slate-400" size={16} /><Input className="pl-9" placeholder="ID, name, or email" value={search} onChange={(e) => { setPage(1); setSearch(e.target.value); }} /></div></Field>
        <Field label="Department" className="min-w-[180px]"><Select value={departmentId} onChange={(e) => { setPage(1); setDepartmentId(e.target.value); }}><option value="">All departments</option>{departments.map((dept) => <option key={dept.id} value={dept.id}>{dept.name}</option>)}</Select></Field>
        <Field label="Employment status" className="min-w-[170px]"><Select value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }}><option value="">All statuses</option><option value="ACTIVE">Active</option><option value="ON_LEAVE">On leave</option><option value="EXITED">Exited</option></Select></Field>
        <div className="pb-2 text-xs text-slate-500">{employeesQuery.data?.pagination.total ?? 0} records</div>
      </div>
      <CardContent className="p-0">
        <Table>
          <TableHeader><TableRow><TableHead>Employee</TableHead><TableHead>Department</TableHead><TableHead>Designation</TableHead><TableHead>Joining date</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
          <TableBody>{employees.map((employee) => <TableRow key={employee.id}>
            <TableCell><div className="font-semibold text-slate-900">{employee.firstName} {employee.lastName}</div><div className="mt-0.5 text-xs text-slate-500">{employee.employeeCode} · {employee.email}</div></TableCell>
            <TableCell>{employee.department.name}</TableCell><TableCell>{employee.designation.name}</TableCell><TableCell>{employee.joiningDate.slice(0, 10)}</TableCell>
            <TableCell><StatusBadge value={employee.status} /></TableCell>
            <TableCell><div className="flex justify-end gap-1">
              <Button variant="ghost" size="icon" title="View profile" onClick={() => setViewing(employee)}><Eye size={16} /></Button>
              <Button variant="ghost" size="icon" title="Edit employee" onClick={() => openEdit(employee)}><Pencil size={15} /></Button>
              {canDeactivate && employee.status !== 'EXITED' && <Button variant="ghost" size="icon" title="Deactivate employee" onClick={() => setDeactivating(employee)}><UserMinus size={16} className="text-red-600" /></Button>}
            </div></TableCell>
          </TableRow>)}</TableBody>
        </Table>
        {!employees.length && <EmptyTable text="No employee records match the selected search and filters." />}
        <Pagination page={employeesQuery.data?.pagination.page ?? 1} pages={employeesQuery.data?.pagination.pages ?? 1} onChange={setPage} />
      </CardContent>
    </Card>
    <EmployeeFormDialog
      open={dialogOpen}
      onOpenChange={setDialogOpen}
      editing={editing}
      departments={departments}
      onSubmit={saveEmployee}
    />
    <Dialog open={Boolean(viewing)} onOpenChange={(open) => { if (!open) setViewing(null); }} title="Employee profile" description={viewing ? `${viewing.employeeCode} · ${viewing.status.replace(/_/g, ' ')}` : undefined}>
      {viewing && <div className="grid gap-4 sm:grid-cols-2">
        <ProfileField label="Full name" value={`${viewing.firstName} ${viewing.lastName}`} />
        <ProfileField label="Designation" value={viewing.designation.name} />
        <ProfileField label="Department" value={viewing.department.name} />
        <ProfileField label="Work email" value={viewing.email} />
        <ProfileField label="Phone" value={viewing.phone} />
        <ProfileField label="Joining date" value={viewing.joiningDate.slice(0, 10)} />
        <ProfileField label="Address" value={viewing.address || 'Not provided'} />
        <ProfileField label="Emergency contact" value={viewing.emergencyContact || 'Not provided'} />
      </div>}
    </Dialog>
    <ConfirmDialog open={Boolean(deactivating)} onOpenChange={(open) => { if (!open) setDeactivating(null); }}
      title="Deactivate employee" description={`Mark ${deactivating?.firstName ?? ''} ${deactivating?.lastName ?? ''} as exited? Their history will remain in reports.`}
      confirmLabel="Deactivate" onConfirm={() => void deactivate()} />
  </>;
}

function ProfileField({ label, value }: { label: string; value: string }) {
  return <div><div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div><div className="mt-1 text-sm text-slate-900">{value}</div></div>;
}

function EmployeeFormDialog({
  open, onOpenChange, editing, departments, onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: Employee | null;
  departments: Department[];
  onSubmit: (values: EmployeeValues) => Promise<void>;
}) {
  const form = useForm<EmployeeValues>({ resolver: zodResolver(employeeSchema), defaultValues: blankEmployee });
  const { reset } = form;
  const selectedDepartment = useWatch({ control: form.control, name: 'departmentId' });
  const options = useMemo(() => departments.find((department) => department.id === selectedDepartment)?.designations ?? [], [departments, selectedDepartment]);
  useEffect(() => {
    if (open && editing) reset({
      employeeCode: editing.employeeCode, firstName: editing.firstName, lastName: editing.lastName,
      email: editing.email, phone: editing.phone, departmentId: editing.departmentId,
      designationId: editing.designationId, joiningDate: editing.joiningDate.slice(0, 10),
      status: editing.status, exitDate: editing.exitDate?.slice(0, 10) ?? '',
      address: editing.address ?? '', emergencyContact: editing.emergencyContact ?? '',
    });
    else if (open) reset({ ...blankEmployee, joiningDate: new Date().toISOString().slice(0, 10) });
  }, [open, editing, reset]);
  const submit = form.handleSubmit(onSubmit);

  return <Dialog open={open} onOpenChange={onOpenChange} title={editing ? 'Edit employee' : 'Add employee'} description="Employee details are stored centrally and changes are audit logged.">
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Field label="Employee ID *" error={form.formState.errors.employeeCode?.message}><Input {...form.register('employeeCode')} disabled={Boolean(editing)} placeholder="EMP011" /></Field>
      <Field label="First name *" error={form.formState.errors.firstName?.message}><Input {...form.register('firstName')} /></Field>
      <Field label="Last name *" error={form.formState.errors.lastName?.message}><Input {...form.register('lastName')} /></Field>
      <Field label="Work email *" error={form.formState.errors.email?.message}><Input type="email" {...form.register('email')} /></Field>
      <Field label="Phone number *" error={form.formState.errors.phone?.message}><Input {...form.register('phone')} /></Field>
      <Field label="Joining date *" error={form.formState.errors.joiningDate?.message}><Input type="date" {...form.register('joiningDate')} /></Field>
      <Field label="Department *" error={form.formState.errors.departmentId?.message}><Select {...form.register('departmentId')} onChange={(event) => {
        form.setValue('departmentId', event.target.value, { shouldValidate: true });
        form.setValue('designationId', '', { shouldValidate: true });
      }}><option value="">Select department</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
      <Field label="Designation *" error={form.formState.errors.designationId?.message}><Select {...form.register('designationId')} disabled={!options.length}><option value="">Select designation</option>{options.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
      <Field label="Employment status"><Select {...form.register('status')}><option value="ACTIVE">Active</option><option value="ON_LEAVE">On leave</option><option value="EXITED">Exited</option></Select></Field>
      <Field label="Exit date" error={form.formState.errors.exitDate?.message}><Input type="date" {...form.register('exitDate')} /></Field>
      <Field label="Address" className="sm:col-span-2"><Textarea {...form.register('address')} placeholder="Optional" /></Field>
      <Field label="Emergency contact" className="sm:col-span-2"><Input {...form.register('emergencyContact')} placeholder="Name and contact number" /></Field>
      <div className="flex justify-end gap-2 pt-2 sm:col-span-2"><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? 'Saving…' : editing ? 'Save changes' : 'Create employee'}</Button></div>
    </form>
  </Dialog>;
}
