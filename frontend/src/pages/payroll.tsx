import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm, type UseFormRegister } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Download, FilePlus2, Pencil, Plus, Settings2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError, download } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import type { Employee, PayrollRecord } from '@/types';
import { formatMoney } from '@/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/field';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ConfirmDialog, EmptyState } from '@/components/ui/confirm-dialog';
import { ErrorPanel, LoadingPanel, Metric, PageHeader, StatusBadge } from '@/components/page';

interface SalaryStructure {
  id: string; employeeId: string; effectiveFrom: string; effectiveTo: string | null;
  basic: string; hra: string; conveyance: string; specialAllowance: string;
  pfEligible: boolean; esiEligible: boolean; professionalTaxEligible: boolean;
  employee: { employeeCode: string; firstName: string; lastName: string; department: { name: string } };
}
interface Rules {
  id: string; currency: string; pfEnabled: boolean; employeePfRate: string; employerPfRate: string; pfWageCeiling: string | null;
  esiEnabled: boolean; employeeEsiRate: string; employerEsiRate: string; esiWageCeiling: string | null;
  professionalTaxEnabled: boolean; professionalTaxFlat: string;
}
interface PayrollAdjustment {
  id: string; kind: 'EARNING' | 'DEDUCTION'; description: string; amount: string;
  employee: { employeeCode: string; firstName: string; lastName: string };
}
const salarySchema = z.object({
  employeeId: z.string().min(1, 'Select an employee.'),
  effectiveFrom: z.string().min(1, 'Effective date is required.'),
  effectiveTo: z.string().optional(),
  basic: z.coerce.number().min(0.01, 'Basic salary must be greater than zero.'),
  hra: z.coerce.number().min(0),
  conveyance: z.coerce.number().min(0),
  specialAllowance: z.coerce.number().min(0),
  pfEligible: z.boolean(),
  esiEligible: z.boolean(),
  professionalTaxEligible: z.boolean(),
});
const rulesSchema = z.object({
  currency: z.string().length(3),
  pfEnabled: z.boolean(), employeePfRate: z.coerce.number().min(0).max(1), employerPfRate: z.coerce.number().min(0).max(1), pfWageCeiling: z.coerce.number().min(0).nullable(),
  esiEnabled: z.boolean(), employeeEsiRate: z.coerce.number().min(0).max(1), employerEsiRate: z.coerce.number().min(0).max(1), esiWageCeiling: z.coerce.number().min(0).nullable(),
  professionalTaxEnabled: z.boolean(), professionalTaxFlat: z.coerce.number().min(0),
});
const adjustmentSchema = z.object({
  employeeId: z.string().min(1, 'Select an employee.'),
  kind: z.enum(['EARNING', 'DEDUCTION']),
  description: z.string().trim().min(2).max(200),
  amount: z.coerce.number().positive('Amount must be greater than zero.').max(100_000_000),
});
type SalaryValues = z.infer<typeof salarySchema>;
type RuleValues = z.infer<typeof rulesSchema>;
type AdjustmentValues = z.infer<typeof adjustmentSchema>;
const currentMonth = new Date().toISOString().slice(0, 7);
const toValues = (rule: Rules): RuleValues => ({
  currency: rule.currency,
  pfEnabled: rule.pfEnabled,
  employeePfRate: Number(rule.employeePfRate),
  employerPfRate: Number(rule.employerPfRate),
  pfWageCeiling: rule.pfWageCeiling === null ? null : Number(rule.pfWageCeiling),
  esiEnabled: rule.esiEnabled,
  employeeEsiRate: Number(rule.employeeEsiRate),
  employerEsiRate: Number(rule.employerEsiRate),
  esiWageCeiling: rule.esiWageCeiling === null ? null : Number(rule.esiWageCeiling),
  professionalTaxEnabled: rule.professionalTaxEnabled,
  professionalTaxFlat: Number(rule.professionalTaxFlat),
});

export function PayrollPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'HR_ADMIN';
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(currentMonth);
  const [salaryOpen, setSalaryOpen] = useState(false);
  const [editingSalary, setEditingSalary] = useState<SalaryStructure | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [adjustmentOpen, setAdjustmentOpen] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [processConfirm, setProcessConfirm] = useState(false);
  const [year, monthNum] = month.split('-').map(Number);
  const recordsQuery = useQuery({
    queryKey: ['payroll', month, isAdmin],
    queryFn: () => api<{ records: PayrollRecord[] }>(isAdmin ? `/payroll/records?year=${year}&month=${monthNum}` : '/payroll/my-records'),
    enabled: user?.role !== 'HR_EXECUTIVE',
  });
  const structuresQuery = useQuery({ queryKey: ['salary-structures'], queryFn: () => api<{ structures: SalaryStructure[] }>('/payroll/structures'), enabled: isAdmin });
  const rulesQuery = useQuery({ queryKey: ['payroll-rules'], queryFn: () => api<{ rules: Rules }>('/payroll/rules'), enabled: isAdmin });
  const employeesQuery = useQuery({ queryKey: ['employees', 'payroll-dropdown'], queryFn: () => api<{ employees: Employee[] }>('/employees?limit=100'), enabled: isAdmin });
  const adjustmentsQuery = useQuery({
    queryKey: ['payroll-adjustments', year, monthNum],
    queryFn: () => api<{ adjustments: PayrollAdjustment[] }>(`/payroll/adjustments?year=${year}&month=${monthNum}`),
    enabled: isAdmin,
  });

  const process = async () => {
    setProcessing(true);
    try {
      const result = await api<{ processedCount: number }>('/payroll/process', { method: 'POST', body: JSON.stringify({ year, month: monthNum }) });
      toast.success(`Payroll processed for ${result.processedCount} employees.`);
      await queryClient.invalidateQueries({ queryKey: ['payroll'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (error) { toast.error(error instanceof ApiError ? error.message : 'Payroll processing failed.'); }
    finally { setProcessing(false); setProcessConfirm(false); }
  };
  const saveSalary = async (values: SalaryValues) => {
    try {
      const { employeeId, ...structureValues } = values;
      const payload = { ...structureValues, effectiveTo: structureValues.effectiveTo || null };
      if (editingSalary) {
        await api(`/payroll/structures/${editingSalary.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
      } else {
        await api('/payroll/structures', { method: 'POST', body: JSON.stringify({ ...payload, employeeId }) });
      }
      toast.success(editingSalary ? 'Salary structure updated.' : 'Salary structure saved.');
      setSalaryOpen(false);
      setEditingSalary(null);
      await queryClient.invalidateQueries({ queryKey: ['salary-structures'] });
    } catch (error) { toast.error(error instanceof ApiError ? error.message : 'Could not save salary structure.'); }
  };
  const saveRules = async (values: RuleValues) => {
    try {
      await api('/payroll/rules', { method: 'PUT', body: JSON.stringify(values) });
      toast.success('Payroll rules updated.');
      setRulesOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['payroll-rules'] });
    } catch (error) { toast.error(error instanceof ApiError ? error.message : 'Could not update payroll rules.'); }
  };
  const saveAdjustment = async (values: AdjustmentValues) => {
    try {
      await api('/payroll/adjustments', { method: 'POST', body: JSON.stringify({ ...values, year, month: monthNum }) });
      toast.success('Payroll adjustment added.');
      setAdjustmentOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['payroll-adjustments', year, monthNum] });
    } catch (error) { toast.error(error instanceof ApiError ? error.message : 'Could not add payroll adjustment.'); }
  };
  if (user?.role === 'HR_EXECUTIVE') return <ErrorPanel message="Payroll access is restricted to HR Admin and employees viewing their own payslips." />;
  if (recordsQuery.isPending || (isAdmin && (structuresQuery.isPending || rulesQuery.isPending || employeesQuery.isPending || adjustmentsQuery.isPending))) return <LoadingPanel />;
  if (recordsQuery.isError) return <ErrorPanel message={recordsQuery.error.message} retry={() => void recordsQuery.refetch()} />;
  if (isAdmin && structuresQuery.isError) return <ErrorPanel message={structuresQuery.error.message} retry={() => void structuresQuery.refetch()} />;
  if (isAdmin && rulesQuery.isError) return <ErrorPanel message={rulesQuery.error.message} retry={() => void rulesQuery.refetch()} />;
  if (isAdmin && employeesQuery.isError) return <ErrorPanel message={employeesQuery.error.message} retry={() => void employeesQuery.refetch()} />;
  if (isAdmin && adjustmentsQuery.isError) return <ErrorPanel message={adjustmentsQuery.error.message} retry={() => void adjustmentsQuery.refetch()} />;
  const records = recordsQuery.data.records.filter((record) => !isAdmin || (record.period.year === year && record.period.month === monthNum));
  const gross = records.reduce((sum, record) => sum + Number(record.gross), 0);
  const net = records.reduce((sum, record) => sum + Number(record.net), 0);
  const rules = rulesQuery.data?.rules;

  return <>
    <PageHeader title={isAdmin ? 'Payroll management' : 'My payslips'} description={isAdmin
      ? 'Maintain salary structures, configure explicit statutory assumptions, and process monthly payroll.'
      : 'Secure access to your own processed payroll history and downloadable payslips.'}
      action={isAdmin ? <><Button variant="outline" onClick={() => setRulesOpen(true)}><Settings2 size={16} />Payroll rules</Button><Button variant="outline" onClick={() => { setEditingSalary(null); setSalaryOpen(true); }}><FilePlus2 size={16} />Salary structure</Button><Button onClick={() => setProcessConfirm(true)}>Process payroll</Button></> : undefined} />
    <div className="mb-5 flex flex-wrap items-end gap-3">
      {isAdmin && <Field label="Payroll month"><Input type="month" value={month} onChange={(e) => setMonth(e.target.value || currentMonth)} /></Field>}
      <Metric label={isAdmin ? 'Gross payroll' : 'Gross pay'} value={formatMoney(gross)} note={isAdmin ? `${records.length} employee payslips · ${month}` : 'For the selected pay period'} icon={<span className="font-bold">₹</span>} />
      <Metric label="Net pay" value={formatMoney(net)} note={isAdmin ? 'After configured employee deductions' : 'Your take-home pay'} icon={<span className="font-bold">₹</span>} />
      {isAdmin && rules && <div className="pb-1 text-xs text-slate-500">PF {rules.pfEnabled ? 'enabled' : 'disabled'} · ESI {rules.esiEnabled ? 'enabled' : 'disabled'} · PT {rules.professionalTaxEnabled ? 'enabled' : 'disabled'}</div>}
    </div>
    <Card>
      <div className="border-b px-4 py-4"><h2 className="font-semibold">{isAdmin ? `Payroll records · ${month}` : 'Payroll history'}</h2><p className="mt-1 text-sm text-slate-500">Payroll is calculated using the rules and salary structures in effect for the period.</p></div>
      <CardContent className="p-0">
        <Table><TableHeader><TableRow><TableHead>{isAdmin ? 'Employee' : 'Period'}</TableHead>{isAdmin && <TableHead>Department</TableHead>}<TableHead>Period</TableHead><TableHead>Basic</TableHead><TableHead>Gross</TableHead><TableHead>PF</TableHead><TableHead>ESI</TableHead><TableHead>Other deductions</TableHead><TableHead>Net salary</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Payslip</TableHead></TableRow></TableHeader>
          <TableBody>{records.map((record) => <TableRow key={record.id}>
            <TableCell>{isAdmin ? <><div className="font-medium">{record.employee?.firstName} {record.employee?.lastName}</div><div className="text-xs text-slate-500">{record.employee?.employeeCode}</div></> : `${record.period.year}-${String(record.period.month).padStart(2, '0')}`}</TableCell>
            {isAdmin && <TableCell>{record.employee?.department.name}</TableCell>}
            <TableCell>{record.period.year}-{String(record.period.month).padStart(2, '0')}</TableCell><TableCell>{formatMoney(record.basic, record.currency)}</TableCell><TableCell>{formatMoney(record.gross, record.currency)}</TableCell>
            <TableCell>{formatMoney(record.employeePf, record.currency)}</TableCell><TableCell>{formatMoney(record.employeeEsi, record.currency)}</TableCell><TableCell>{formatMoney(Number(record.professionalTax) + Number(record.otherDeductions), record.currency)}</TableCell><TableCell className="font-semibold">{formatMoney(record.net, record.currency)}</TableCell><TableCell><StatusBadge value={record.period.status} /></TableCell>
            <TableCell className="text-right"><Button variant="outline" size="sm" onClick={() => download(`/payroll/records/${record.id}/payslip.pdf`, `payslip-${record.period.year}-${String(record.period.month).padStart(2, '0')}.pdf`).catch((error: unknown) => toast.error(error instanceof Error ? error.message : 'Could not download payslip.'))}><Download size={14} />PDF</Button></TableCell>
          </TableRow>)}</TableBody></Table>
        {!records.length && <div className="p-4"><EmptyState>{isAdmin ? 'No payroll has been processed for this month.' : 'No payslips are available yet.'}</EmptyState></div>}
      </CardContent>
    </Card>
    {isAdmin && <Card className="mt-5">
      <div className="border-b px-4 py-4"><h2 className="font-semibold">Salary structures</h2><p className="mt-1 text-sm text-slate-500">Effective-dated salary components used when payroll is processed. Structures used by processed payroll cannot be edited.</p></div>
      <CardContent className="p-0"><Table><TableHeader><TableRow><TableHead>Employee</TableHead><TableHead>Department</TableHead><TableHead>Effective from</TableHead><TableHead>Basic</TableHead><TableHead>HRA</TableHead><TableHead>Conveyance</TableHead><TableHead>Special allowance</TableHead><TableHead>Statutory eligibility</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
        <TableBody>{structuresQuery.data?.structures.map((item) => <TableRow key={item.id}><TableCell>{item.employee.firstName} {item.employee.lastName} <span className="text-xs text-slate-500">({item.employee.employeeCode})</span></TableCell><TableCell>{item.employee.department.name}</TableCell><TableCell>{item.effectiveFrom.slice(0, 10)}</TableCell><TableCell>{formatMoney(item.basic)}</TableCell><TableCell>{formatMoney(item.hra)}</TableCell><TableCell>{formatMoney(item.conveyance)}</TableCell><TableCell>{formatMoney(item.specialAllowance)}</TableCell><TableCell>{[item.pfEligible && 'PF', item.esiEligible && 'ESI', item.professionalTaxEligible && 'PT'].filter(Boolean).join(' · ') || 'None'}</TableCell><TableCell className="text-right"><Button variant="outline" size="sm" onClick={() => { setEditingSalary(item); setSalaryOpen(true); }}><Pencil size={14} />Edit</Button></TableCell></TableRow>)}</TableBody></Table>
        {!structuresQuery.data?.structures.length && <div className="p-4"><EmptyState>No salary structures configured.</EmptyState></div>}
      </CardContent>
    </Card>}
    {isAdmin && <Card className="mt-5">
      <div className="flex items-center justify-between border-b px-4 py-4"><div><h2 className="font-semibold">Monthly payroll adjustments</h2><p className="mt-1 text-sm text-slate-500">Employee-specific earnings and deductions for {month}; locked after processing.</p></div><Button variant="outline" onClick={() => setAdjustmentOpen(true)}><Plus size={16} />Add adjustment</Button></div>
      <CardContent className="p-0">
        <Table><TableHeader><TableRow><TableHead>Employee</TableHead><TableHead>Type</TableHead><TableHead>Description</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
          <TableBody>{adjustmentsQuery.data?.adjustments.map((item) => <TableRow key={item.id}><TableCell>{item.employee.firstName} {item.employee.lastName} <span className="text-xs text-slate-500">({item.employee.employeeCode})</span></TableCell><TableCell>{item.kind === 'EARNING' ? 'Earning' : 'Deduction'}</TableCell><TableCell>{item.description}</TableCell><TableCell className="text-right">{formatMoney(item.amount)}</TableCell></TableRow>)}</TableBody></Table>
        {!adjustmentsQuery.data?.adjustments.length && <div className="p-4"><EmptyState>No adjustments configured for this month.</EmptyState></div>}
      </CardContent>
    </Card>}
    {isAdmin && <SalaryDialog open={salaryOpen} onOpenChange={(open) => { setSalaryOpen(open); if (!open) setEditingSalary(null); }} editing={editingSalary} employees={employeesQuery.data?.employees ?? []} onSubmit={saveSalary} />}
    {isAdmin && <AdjustmentDialog open={adjustmentOpen} onOpenChange={setAdjustmentOpen} employees={employeesQuery.data?.employees ?? []} onSubmit={saveAdjustment} />}
    {isAdmin && rules && <RulesDialog open={rulesOpen} onOpenChange={setRulesOpen} rules={rules} onSubmit={saveRules} />}
    {isAdmin && <ConfirmDialog open={processConfirm} onOpenChange={setProcessConfirm} title={`Process payroll for ${month}?`} description="Payroll processing is irreversible in this sample workflow. Confirm that salary structures and configured deductions have been verified." confirmLabel={processing ? 'Processing…' : 'Process payroll'} onConfirm={() => void process()} />}
  </>;
}

function SalaryDialog({ open, onOpenChange, editing, employees, onSubmit }: {
  open: boolean; onOpenChange: (open: boolean) => void; editing: SalaryStructure | null; employees: Employee[]; onSubmit: (values: SalaryValues) => Promise<void>;
}) {
  const form = useForm<SalaryValues>({ resolver: zodResolver(salarySchema), defaultValues: { employeeId: '', effectiveFrom: new Date().toISOString().slice(0, 10), effectiveTo: '', basic: 0, hra: 0, conveyance: 0, specialAllowance: 0, pfEligible: false, esiEligible: false, professionalTaxEligible: false } });
  const { reset } = form;
  useEffect(() => {
    if (!open) return;
    reset(editing ? {
      employeeId: editing.employeeId,
      effectiveFrom: editing.effectiveFrom.slice(0, 10),
      effectiveTo: editing.effectiveTo?.slice(0, 10) ?? '',
      basic: Number(editing.basic),
      hra: Number(editing.hra),
      conveyance: Number(editing.conveyance),
      specialAllowance: Number(editing.specialAllowance),
      pfEligible: editing.pfEligible,
      esiEligible: editing.esiEligible,
      professionalTaxEligible: editing.professionalTaxEligible,
    } : {
      employeeId: '',
      effectiveFrom: new Date().toISOString().slice(0, 10),
      effectiveTo: '',
      basic: 0,
      hra: 0,
      conveyance: 0,
      specialAllowance: 0,
      pfEligible: false,
      esiEligible: false,
      professionalTaxEligible: false,
    });
  }, [open, editing, reset]);
  return <Dialog open={open} onOpenChange={onOpenChange} title={editing ? 'Edit salary structure' : 'Add salary structure'} description="Enter monthly salary components and the effective date. Do not configure statutory settings without verified company policy.">
    <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4 sm:grid-cols-2">
      <Field label="Employee *" error={form.formState.errors.employeeId?.message} className="sm:col-span-2">{editing ? <><input type="hidden" {...form.register('employeeId')} /><Select disabled value={editing.employeeId}>{employees.filter((employee) => employee.id === editing.employeeId).map((employee) => <option key={employee.id} value={employee.id}>{employee.employeeCode} · {employee.firstName} {employee.lastName}</option>)}</Select></> : <Select {...form.register('employeeId')}><option value="">Select employee</option>{employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.employeeCode} · {employee.firstName} {employee.lastName}</option>)}</Select>}</Field>
      <Field label="Effective from *"><Input type="date" {...form.register('effectiveFrom')} /></Field><Field label="Effective to"><Input type="date" {...form.register('effectiveTo')} /></Field>
      <NumberField label="Basic monthly salary *" name="basic" register={form.register} error={form.formState.errors.basic?.message} />
      <NumberField label="HRA" name="hra" register={form.register} />
      <NumberField label="Conveyance" name="conveyance" register={form.register} />
      <NumberField label="Special allowance" name="specialAllowance" register={form.register} />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" {...form.register('pfEligible')} /> Employee is PF eligible</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" {...form.register('esiEligible')} /> Employee is ESI eligible</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" {...form.register('professionalTaxEligible')} /> Employee is PT eligible</label>
      <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" disabled={form.formState.isSubmitting}>{editing ? 'Update structure' : 'Save structure'}</Button></div>
    </form>
  </Dialog>;
}

function AdjustmentDialog({ open, onOpenChange, employees, onSubmit }: {
  open: boolean; onOpenChange: (open: boolean) => void; employees: Employee[]; onSubmit: (values: AdjustmentValues) => Promise<void>;
}) {
  const form = useForm<AdjustmentValues>({
    resolver: zodResolver(adjustmentSchema),
    defaultValues: { employeeId: '', kind: 'DEDUCTION', description: '', amount: 0 },
  });
  const { reset } = form;
  useEffect(() => { if (open) reset({ employeeId: '', kind: 'DEDUCTION', description: '', amount: 0 }); }, [open, reset]);
  return <Dialog open={open} onOpenChange={onOpenChange} title="Add monthly payroll adjustment" description="Choose one employee and adjustment type. This input applies only to the selected payroll month.">
    <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4 sm:grid-cols-2">
      <Field label="Employee *" error={form.formState.errors.employeeId?.message} className="sm:col-span-2"><Select {...form.register('employeeId')}><option value="">Select employee</option>{employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.employeeCode} · {employee.firstName} {employee.lastName}</option>)}</Select></Field>
      <Field label="Adjustment type *" error={form.formState.errors.kind?.message}><Select {...form.register('kind')}><option value="DEDUCTION">Deduction</option><option value="EARNING">Earning</option></Select></Field>
      <Field label="Amount *" error={form.formState.errors.amount?.message}><Input type="number" step="0.01" min="0.01" {...form.register('amount', { valueAsNumber: true })} /></Field>
      <Field label="Description *" error={form.formState.errors.description?.message} className="sm:col-span-2"><Input maxLength={200} {...form.register('description')} /></Field>
      <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" disabled={form.formState.isSubmitting}>Add adjustment</Button></div>
    </form>
  </Dialog>;
}

function NumberField({ label, name, register, error }: {
  label: string; name: 'basic' | 'hra' | 'conveyance' | 'specialAllowance'; register: UseFormRegister<SalaryValues>; error?: string;
}) {
  return <Field label={label} error={error}><Input type="number" step="0.01" min="0" {...register(name, { valueAsNumber: true })} /></Field>;
}

function RulesDialog({ open, onOpenChange, rules, onSubmit }: { open: boolean; onOpenChange: (open: boolean) => void; rules: Rules; onSubmit: (values: RuleValues) => Promise<void> }) {
  const form = useForm<RuleValues>({ resolver: zodResolver(rulesSchema), values: toValues(rules) });
  return <Dialog open={open} onOpenChange={onOpenChange} title="Payroll statutory assumptions" description="These are configurable sample rules, not a compliance determination. Verify applicable rates, ceilings, and tax rules before use.">
    <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4 sm:grid-cols-2">
      <Field label="Currency code"><Input maxLength={3} {...form.register('currency')} /></Field>
      <div className="flex items-center gap-2 self-end pb-2"><input type="checkbox" {...form.register('pfEnabled')} /><label className="text-sm">Enable PF calculations</label></div>
      <Field label="Employee PF rate (fraction)"><Input type="number" step="0.00001" min="0" max="1" {...form.register('employeePfRate', { valueAsNumber: true })} /></Field>
      <Field label="Employer PF rate (fraction)"><Input type="number" step="0.00001" min="0" max="1" {...form.register('employerPfRate', { valueAsNumber: true })} /></Field>
      <Field label="PF wage ceiling (blank for no ceiling)"><Input type="number" step="0.01" {...form.register('pfWageCeiling', { setValueAs: (value) => value === '' ? null : Number(value) })} /></Field>
      <div className="flex items-center gap-2 self-end pb-2"><input type="checkbox" {...form.register('esiEnabled')} /><label className="text-sm">Enable ESI calculations</label></div>
      <Field label="Employee ESI rate (fraction)"><Input type="number" step="0.00001" min="0" max="1" {...form.register('employeeEsiRate', { valueAsNumber: true })} /></Field>
      <Field label="Employer ESI rate (fraction)"><Input type="number" step="0.00001" min="0" max="1" {...form.register('employerEsiRate', { valueAsNumber: true })} /></Field>
      <Field label="ESI wage ceiling"><Input type="number" step="0.01" {...form.register('esiWageCeiling', { setValueAs: (value) => value === '' ? null : Number(value) })} /></Field>
      <div className="flex items-center gap-2 self-end pb-2"><input type="checkbox" {...form.register('professionalTaxEnabled')} /><label className="text-sm">Enable professional tax</label></div>
      <Field label="Professional tax per month"><Input type="number" step="0.01" min="0" {...form.register('professionalTaxFlat', { valueAsNumber: true })} /></Field>
      <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" disabled={form.formState.isSubmitting}>Save rules</Button></div>
    </form>
  </Dialog>;
}
