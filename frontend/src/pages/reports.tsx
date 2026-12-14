import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { api, download } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import type { Department, Employee } from '@/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/field';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState } from '@/components/ui/confirm-dialog';
import { ErrorPanel, LoadingPanel, PageHeader, Pagination } from '@/components/page';

interface ReportData { report: { title: string; columns: string[]; rows: (string | number)[][] } }
export function ReportsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'HR_ADMIN';
  const [type, setType] = useState('employees');
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [page, setPage] = useState(1);
  const departmentsQuery = useQuery({ queryKey: ['departments'], queryFn: () => api<{ departments: Department[] }>('/departments') });
  const employeesQuery = useQuery({ queryKey: ['employees', 'reports-dropdown'], queryFn: () => api<{ employees: Employee[] }>('/employees?limit=100') });
  const filters = new URLSearchParams();
  filters.set('format', 'json');
  if (startDate && endDate) { filters.set('startDate', startDate); filters.set('endDate', endDate); }
  else filters.set('month', month);
  if (departmentId) filters.set('departmentId', departmentId);
  if (employeeId) filters.set('employeeId', employeeId);
  const query = useQuery({
    queryKey: ['report', type, month, startDate, endDate, departmentId, employeeId],
    queryFn: () => api<ReportData>(`/reports/${type}?${filters.toString()}`),
    enabled: type !== 'payroll' || isAdmin,
  });
  const exportReport = async (format: 'excel' | 'pdf') => {
    const params = new URLSearchParams(filters.toString());
    params.set('format', format);
    try { await download(`/reports/${type}?${params.toString()}`, `${type}-${month}.${format === 'excel' ? 'xlsx' : 'pdf'}`); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Report download failed.'); }
  };
  if (departmentsQuery.isPending || employeesQuery.isPending) return <LoadingPanel />;
  if (departmentsQuery.isError) return <ErrorPanel message={departmentsQuery.error.message} retry={() => void departmentsQuery.refetch()} />;
  if (employeesQuery.isError) return <ErrorPanel message={employeesQuery.error.message} retry={() => void employeesQuery.refetch()} />;
  if (query.isPending) return <LoadingPanel />;
  if (query.isError) return <ErrorPanel message={query.error.message} retry={() => void query.refetch()} />;
  const report = query.data.report;
  const pageSize = 20;
  const rows = report.rows.slice((page - 1) * pageSize, page * pageSize);
  return <>
    <PageHeader title="HR reports" description="Preview company reports and download filtered Excel or PDF exports. Payroll reports are restricted to HR Admin." />
    <Card>
      <div className="grid gap-3 border-b p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <Field label="Report"><Select value={type} onChange={(event) => { setType(event.target.value); setPage(1); }}><option value="employees">Employee master</option><option value="attendance">Monthly attendance</option><option value="leave">Leave summary</option>{isAdmin && <option value="payroll">Payroll summary</option>}<option value="joiners-exits">New joiners and exits</option></Select></Field>
        <Field label="Month"><Input type="month" value={month} onChange={(event) => { setMonth(event.target.value); setPage(1); }} /></Field>
        <Field label="Start date (optional)"><Input type="date" value={startDate} onChange={(event) => { setStartDate(event.target.value); setPage(1); }} /></Field>
        <Field label="End date (optional)"><Input type="date" value={endDate} onChange={(event) => { setEndDate(event.target.value); setPage(1); }} /></Field>
        <Field label="Department"><Select value={departmentId} onChange={(event) => { setDepartmentId(event.target.value); setPage(1); }}><option value="">All departments</option>{departmentsQuery.data.departments.map((dept) => <option key={dept.id} value={dept.id}>{dept.name}</option>)}</Select></Field>
        <Field label="Employee"><Select value={employeeId} onChange={(event) => { setEmployeeId(event.target.value); setPage(1); }}><option value="">All employees</option>{employeesQuery.data.employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.employeeCode} · {employee.firstName} {employee.lastName}</option>)}</Select></Field>
      </div>
      {Boolean(startDate) !== Boolean(endDate) && <div className="border-b bg-amber-50 px-4 py-2 text-xs text-amber-800">Choose both start and end dates to use a custom date range. Otherwise, the selected month is used.</div>}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-4"><div><h2 className="font-semibold">{report.title}</h2><p className="mt-1 text-sm text-slate-500">{report.rows.length} rows · {report.columns.length} columns</p></div><div className="flex gap-2"><Button variant="outline" onClick={() => void exportReport('excel')}><FileSpreadsheet size={16} />Excel</Button><Button variant="outline" onClick={() => void exportReport('pdf')}><FileText size={16} />PDF</Button></div></div>
      <CardContent className="p-0">
        {report.rows.length ? <Table><TableHeader><TableRow>{report.columns.map((column) => <TableHead key={column}>{column}</TableHead>)}</TableRow></TableHeader><TableBody>{rows.map((row, rowIndex) => <TableRow key={`${page}-${rowIndex}`}>{row.map((cell, index) => <TableCell key={`${index}`} className="whitespace-nowrap">{String(cell)}</TableCell>)}</TableRow>)}</TableBody></Table> : <div className="p-4"><EmptyState>This report has no rows for the selected filters.</EmptyState></div>}
        <Pagination page={page} pages={Math.max(1, Math.ceil(report.rows.length / pageSize))} onChange={setPage} />
      </CardContent>
    </Card>
  </>;
}
