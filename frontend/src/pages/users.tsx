import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Pencil, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api';
import type { Employee } from '@/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/field';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState } from '@/components/ui/confirm-dialog';
import { ErrorPanel, LoadingPanel, PageHeader, StatusBadge } from '@/components/page';

interface UserRecord { id: string; email: string; role: 'HR_ADMIN' | 'HR_EXECUTIVE' | 'EMPLOYEE'; employeeId: string | null; createdAt: string }
const schema = z.object({
  email: z.string().email('Enter a valid email address.'),
  password: z.string().min(12, 'Use at least 12 characters.').max(128),
  role: z.enum(['HR_ADMIN', 'HR_EXECUTIVE', 'EMPLOYEE']),
  employeeId: z.string().optional(),
}).superRefine((data, ctx) => {
  if (data.role === 'EMPLOYEE' && !data.employeeId) ctx.addIssue({ code: 'custom', message: 'Select the employee this account belongs to.', path: ['employeeId'] });
  if (data.role !== 'EMPLOYEE' && data.employeeId) ctx.addIssue({ code: 'custom', message: 'Only employee accounts can be linked to an employee record.', path: ['employeeId'] });
});
type Values = z.infer<typeof schema>;
const editSchema = z.object({
  email: z.string().email('Enter a valid email address.'),
  password: z.string().optional(),
  role: z.enum(['HR_ADMIN', 'HR_EXECUTIVE', 'EMPLOYEE']),
  employeeId: z.string().nullable(),
}).superRefine((data, ctx) => {
  if (data.password && data.password.length < 12) ctx.addIssue({ code: 'custom', message: 'Use at least 12 characters.', path: ['password'] });
  if (data.role === 'EMPLOYEE' && !data.employeeId) ctx.addIssue({ code: 'custom', message: 'Select the employee this account belongs to.', path: ['employeeId'] });
  if (data.role !== 'EMPLOYEE' && data.employeeId) ctx.addIssue({ code: 'custom', message: 'Only employee accounts can be linked to an employee record.', path: ['employeeId'] });
});
type EditValues = z.infer<typeof editSchema>;

export function UsersPage() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<UserRecord | null>(null);
  const usersQuery = useQuery({ queryKey: ['users'], queryFn: () => api<{ users: UserRecord[] }>('/users') });
  const employeesQuery = useQuery({ queryKey: ['employees', 'users-dropdown'], queryFn: () => api<{ employees: Employee[] }>('/employees?limit=100') });
  const createUser = async (values: Values) => {
    try {
      await api('/users', { method: 'POST', body: JSON.stringify({ ...values, employeeId: values.role === 'EMPLOYEE' ? values.employeeId : null }) });
      toast.success('User account created. Share the temporary password through an approved secure channel.');
      setOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['users'] });
    } catch (error) { toast.error(error instanceof ApiError ? error.message : 'Could not create user account.'); }
  };
  const updateUser = async (values: EditValues) => {
    if (!editing) return;
    try {
      const { password, ...details } = values;
      await api(`/users/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...details,
          employeeId: values.role === 'EMPLOYEE' ? values.employeeId : null,
          ...(password ? { password } : {}),
        }),
      });
      toast.success(password ? 'Account updated and password reset.' : 'Account updated.');
      setEditing(null);
      await queryClient.invalidateQueries({ queryKey: ['users'] });
    } catch (error) { toast.error(error instanceof ApiError ? error.message : 'Could not update user account.'); }
  };
  if (usersQuery.isPending || employeesQuery.isPending) return <LoadingPanel />;
  if (usersQuery.isError) return <ErrorPanel message={usersQuery.error.message} retry={() => void usersQuery.refetch()} />;
  if (employeesQuery.isError) return <ErrorPanel message={employeesQuery.error.message} retry={() => void employeesQuery.refetch()} />;
  return <>
    <PageHeader title="User access" description="Create and update role-based login accounts. Employee logins must use the employee’s existing email and are scoped to their own records."
      action={<Button onClick={() => setOpen(true)}><UserPlus size={16} />Create account</Button>} />
    <Card><div className="border-b px-4 py-4"><h2 className="font-semibold">Authorized accounts</h2><p className="mt-1 text-sm text-slate-500">Password hashes are never returned by the API.</p></div>
      <CardContent className="p-0"><Table><TableHeader><TableRow><TableHead>Email</TableHead><TableHead>Role</TableHead><TableHead>Employee link</TableHead><TableHead>Created</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
        <TableBody>{usersQuery.data.users.map((account) => {
          const employee = employeesQuery.data.employees.find((item) => item.id === account.employeeId);
          return <TableRow key={account.id}><TableCell className="font-medium">{account.email}</TableCell><TableCell><StatusBadge value={account.role} /></TableCell><TableCell>{employee ? `${employee.employeeCode} · ${employee.firstName} ${employee.lastName}` : '—'}</TableCell><TableCell>{new Date(account.createdAt).toLocaleDateString()}</TableCell><TableCell className="text-right"><Button variant="outline" size="sm" onClick={() => setEditing(account)}><Pencil size={14} />Edit</Button></TableCell></TableRow>;
        })}</TableBody></Table>
        {!usersQuery.data.users.length && <div className="p-4"><EmptyState>No user accounts found.</EmptyState></div>}
      </CardContent>
    </Card>
    <UserDialog open={open} onOpenChange={setOpen} employees={employeesQuery.data.employees} onSubmit={createUser} />
    <EditUserDialog open={Boolean(editing)} onOpenChange={(isOpen) => { if (!isOpen) setEditing(null); }} account={editing} employees={employeesQuery.data.employees} onSubmit={updateUser} />
  </>;
}

function UserDialog({ open, onOpenChange, employees, onSubmit }: { open: boolean; onOpenChange: (open: boolean) => void; employees: Employee[]; onSubmit: (values: Values) => Promise<void> }) {
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '', role: 'HR_EXECUTIVE', employeeId: '' } });
  const { reset } = form;
  useEffect(() => { if (open) reset({ email: '', password: '', role: 'HR_EXECUTIVE', employeeId: '' }); }, [open, reset]);
  const role = form.watch('role');
  const employeeId = form.watch('employeeId');
  const selectedEmployee = employees.find((employee) => employee.id === employeeId);
  return <Dialog open={open} onOpenChange={onOpenChange} title="Create user account" description="Use a temporary random password and provide it through your company’s approved secure channel.">
    <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4">
      <Field label="Role"><Select {...form.register('role', { onChange: (event) => { if (event.target.value !== 'EMPLOYEE') form.setValue('employeeId', '', { shouldValidate: true }); } })}><option value="HR_EXECUTIVE">HR Executive</option><option value="HR_ADMIN">HR Admin</option><option value="EMPLOYEE">Employee</option></Select></Field>
      {role === 'EMPLOYEE' && <Field label="Employee *" error={form.formState.errors.employeeId?.message}><Select {...form.register('employeeId')} onChange={(event) => {
        form.setValue('employeeId', event.target.value, { shouldValidate: true });
        const employee = employees.find((item) => item.id === event.target.value);
        if (employee) form.setValue('email', employee.email, { shouldValidate: true });
      }}><option value="">Select employee</option>{employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.employeeCode} · {employee.firstName} {employee.lastName}</option>)}</Select></Field>}
      <Field label="Login email *" error={form.formState.errors.email?.message}><Input type="email" readOnly={role === 'EMPLOYEE'} {...form.register('email')} /></Field>
      {selectedEmployee && <div className="text-xs text-slate-500">Employee account email is matched to {selectedEmployee.email}.</div>}
      <Field label="Temporary password *" error={form.formState.errors.password?.message} hint="At least 12 characters. It is not possible to view the password after creation."><Input type="password" autoComplete="new-password" {...form.register('password')} /></Field>
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? 'Creating…' : 'Create account'}</Button></div>
    </form>
  </Dialog>;
}

function EditUserDialog({ open, onOpenChange, account, employees, onSubmit }: {
  open: boolean; onOpenChange: (open: boolean) => void; account: UserRecord | null; employees: Employee[]; onSubmit: (values: EditValues) => Promise<void>;
}) {
  const form = useForm<EditValues>({
    resolver: zodResolver(editSchema),
    defaultValues: { email: '', password: '', role: 'HR_EXECUTIVE', employeeId: null },
  });
  const { reset } = form;
  useEffect(() => {
    if (!open || !account) return;
    reset({ email: account.email, password: '', role: account.role, employeeId: account.employeeId });
  }, [open, account, reset]);
  const role = form.watch('role');
  const employeeId = form.watch('employeeId');
  const selectedEmployee = employees.find((employee) => employee.id === employeeId);

  return <Dialog open={open} onOpenChange={onOpenChange} title="Edit user account" description="Update account details and access. Passwords are never displayed; leave the password field empty to keep the current password.">
    <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4">
      <Field label="Role"><Select {...form.register('role', { onChange: (event) => {
        if (event.target.value !== 'EMPLOYEE') form.setValue('employeeId', null, { shouldValidate: true });
        else form.setValue('employeeId', '', { shouldValidate: true });
      } })}><option value="HR_EXECUTIVE">HR Executive</option><option value="HR_ADMIN">HR Admin</option><option value="EMPLOYEE">Employee</option></Select></Field>
      {role === 'EMPLOYEE' && <Field label="Employee *" error={form.formState.errors.employeeId?.message}><Select value={employeeId ?? ''} onChange={(event) => {
        const selectedId = event.target.value;
        form.setValue('employeeId', selectedId || null, { shouldValidate: true });
        const employee = employees.find((item) => item.id === selectedId);
        if (employee) form.setValue('email', employee.email, { shouldValidate: true });
      }}><option value="">Select employee</option>{employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.employeeCode} · {employee.firstName} {employee.lastName}</option>)}</Select></Field>}
      <Field label="Login email *" error={form.formState.errors.email?.message}><Input type="email" readOnly={role === 'EMPLOYEE'} {...form.register('email')} /></Field>
      {selectedEmployee && <div className="text-xs text-slate-500">Employee account email must match {selectedEmployee.email}.</div>}
      <Field label="New password" error={form.formState.errors.password?.message} hint="Leave blank to keep the current password. To reset it, enter at least 12 characters."><Input type="password" autoComplete="new-password" {...form.register('password')} /></Field>
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? 'Saving…' : 'Save changes'}</Button></div>
    </form>
  </Dialog>;
}
