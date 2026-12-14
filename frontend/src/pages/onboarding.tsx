import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckCircle2, RefreshCw } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import type { Employee } from '@/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Field, Select } from '@/components/ui/field';
import { ErrorPanel, LoadingPanel, PageHeader, StatusBadge } from '@/components/page';
import { EmptyState } from '@/components/ui/confirm-dialog';
import { Progress } from '@/components/ui/progress';

interface OnboardingData {
  onboarding: {
    id: string; employeeCode: string; firstName: string; lastName: string; joiningDate: string;
    onboardingDocuments: { id: string; documentType: string; status: string; notes: string | null; verifiedAt: string | null }[];
    inductionTasks: { id: string; title: string; status: string; completedAt: string | null }[];
  };
  progress: { complete: number; total: number; percentage: number };
}
const documents = ['PENDING', 'RECEIVED', 'VERIFIED', 'REJECTED', 'NOT_APPLICABLE'];
const tasks = ['PENDING', 'COMPLETE', 'NOT_APPLICABLE'];

export function OnboardingPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isHr = user?.role === 'HR_ADMIN' || user?.role === 'HR_EXECUTIVE';
  const [employeeId, setEmployeeId] = useState(user?.employee?.id ?? '');
  const employeesQuery = useQuery({ queryKey: ['employees', 'onboarding-dropdown'], queryFn: () => api<{ employees: Employee[] }>('/employees?limit=100'), enabled: isHr });
  const onboardingQuery = useQuery({
    queryKey: ['onboarding', employeeId],
    queryFn: () => api<OnboardingData>(`/onboarding/${employeeId}`),
    enabled: Boolean(employeeId),
  });
  const updateDocument = async (id: string, status: string) => {
    try {
      await api(`/onboarding/documents/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      toast.success('Document status updated.');
      await queryClient.invalidateQueries({ queryKey: ['onboarding', employeeId] });
    } catch (error) { toast.error(error instanceof ApiError ? error.message : 'Could not update document.'); }
  };
  const updateTask = async (id: string, status: string) => {
    try {
      await api(`/onboarding/tasks/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      toast.success('Induction task updated.');
      await queryClient.invalidateQueries({ queryKey: ['onboarding', employeeId] });
    } catch (error) { toast.error(error instanceof ApiError ? error.message : 'Could not update induction task.'); }
  };
  const initialize = async () => {
    try {
      await api(`/onboarding/${employeeId}/initialize`, { method: 'POST' });
      toast.success('Onboarding checklist initialized.');
      await queryClient.invalidateQueries({ queryKey: ['onboarding', employeeId] });
    } catch (error) { toast.error(error instanceof ApiError ? error.message : 'Could not initialize onboarding.'); }
  };
  if (isHr && employeesQuery.isPending) return <LoadingPanel />;
  if (isHr && employeesQuery.isError) return <ErrorPanel message={employeesQuery.error.message} retry={() => void employeesQuery.refetch()} />;
  const employee = onboardingQuery.data?.onboarding;
  return <>
    <PageHeader title="Employee onboarding" description="Track joining documents and induction progress. Document status only is stored; do not upload actual identity or bank documents to this demo." />
    {isHr && <div className="mb-5 max-w-sm"><Field label="Employee"><Select value={employeeId} onChange={(event) => setEmployeeId(event.target.value)}><option value="">Select an employee</option>{employeesQuery.data?.employees.map((item) => <option key={item.id} value={item.id}>{item.employeeCode} · {item.firstName} {item.lastName}</option>)}</Select></Field></div>}
    {!employeeId ? <EmptyState>Select an employee to review their onboarding checklist.</EmptyState>
      : onboardingQuery.isPending ? <LoadingPanel />
      : onboardingQuery.isError ? <ErrorPanel message={onboardingQuery.error.message} retry={() => void onboardingQuery.refetch()} />
      : <><Card className="mb-5"><CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div><div className="text-sm text-slate-500">Onboarding progress</div><div className="mt-1 text-xl font-bold">{employee?.firstName} {employee?.lastName} <span className="text-sm font-normal text-slate-500">({employee?.employeeCode})</span></div><div className="mt-1 text-sm text-slate-500">Joining date {employee?.joiningDate.slice(0, 10)} · {onboardingQuery.data.progress.complete} of {onboardingQuery.data.progress.total} checklist items complete</div></div>
        <div className="w-full sm:max-w-xs"><div className="mb-2 flex justify-between text-sm"><span>Completion</span><strong>{onboardingQuery.data.progress.percentage}%</strong></div><Progress value={onboardingQuery.data.progress.percentage} /></div>
        {isHr && <Button variant="outline" onClick={() => void initialize()}><RefreshCw size={15} />Initialize checklist</Button>}
      </CardContent></Card>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card><div className="border-b px-4 py-4"><h2 className="font-semibold">Joining documents</h2><p className="mt-1 text-sm text-slate-500">Offer, appointment, identity and other document verification tracking.</p></div><CardContent className="divide-y p-4">
          {employee?.onboardingDocuments.length ? employee.onboardingDocuments.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"><div><div className="text-sm font-medium">{item.documentType}</div><div className="mt-1 flex items-center gap-2"><StatusBadge value={item.status} />{item.verifiedAt && <span className="text-xs text-slate-500">Verified {new Date(item.verifiedAt).toLocaleDateString()}</span>}</div></div>{isHr ? <Select className="w-40" value={item.status} onChange={(event) => void updateDocument(item.id, event.target.value)}>{documents.map((status) => <option key={status} value={status}>{status.replace(/_/g, ' ')}</option>)}</Select> : <span className="text-xs text-slate-500">{item.notes || ''}</span>}</div>) : <EmptyState>No document checklist has been initialized.</EmptyState>}
        </CardContent></Card>
        <Card><div className="border-b px-4 py-4"><h2 className="font-semibold">Induction checklist</h2><p className="mt-1 text-sm text-slate-500">Company overview, policies, workflows and role orientation.</p></div><CardContent className="divide-y p-4">
          {employee?.inductionTasks.length ? employee.inductionTasks.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"><div className="flex items-center gap-2 text-sm font-medium">{item.status === 'COMPLETE' && <CheckCircle2 size={16} className="text-emerald-600" />}{item.title}</div>{isHr ? <Select className="w-40" value={item.status} onChange={(event) => void updateTask(item.id, event.target.value)}>{tasks.map((status) => <option key={status} value={status}>{status.replace(/_/g, ' ')}</option>)}</Select> : <StatusBadge value={item.status} />}</div>) : <EmptyState>No induction tasks have been initialized.</EmptyState>}
        </CardContent></Card>
      </div></>}
  </>;
}
