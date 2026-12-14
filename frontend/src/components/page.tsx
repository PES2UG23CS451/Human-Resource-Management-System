import type { ReactNode } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';

export function PageHeader({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
    <div><h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1><p className="mt-1.5 max-w-3xl text-sm leading-6 text-slate-500">{description}</p></div>
    {action && <div className="flex flex-wrap gap-2">{action}</div>}
  </div>;
}

export function Metric({ label, value, note, icon }: { label: string; value: string | number; note?: string; icon: ReactNode }) {
  return <Card><CardContent className="flex items-start justify-between p-5">
    <div><div className="text-sm font-medium text-slate-500">{label}</div><div className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{value}</div>{note && <div className="mt-1 text-xs text-slate-500">{note}</div>}</div>
    <div className="grid h-10 w-10 place-items-center rounded-lg bg-blue-50 text-blue-700">{icon}</div>
  </CardContent></Card>;
}

export function LoadingPanel({ label = 'Loading data…' }: { label?: string }) {
  return <div className="flex items-center justify-center gap-2 rounded-xl border bg-white py-14 text-sm text-slate-500"><RefreshCw className="animate-spin" size={16} />{label}</div>;
}

export function ErrorPanel({ message, retry }: { message: string; retry?: () => void }) {
  return <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
    <AlertCircle size={18} className="mt-0.5 shrink-0" /><div className="flex-1">{message}</div>{retry && <Button variant="outline" size="sm" onClick={retry}>Retry</Button>}
  </div>;
}

export function StatusBadge({ value }: { value: string }) {
  const styles: Record<string, string> = {
    ACTIVE: 'bg-emerald-50 text-emerald-700', PRESENT: 'bg-emerald-50 text-emerald-700',
    APPROVED: 'bg-emerald-50 text-emerald-700', VERIFIED: 'bg-emerald-50 text-emerald-700',
    COMPLETE: 'bg-emerald-50 text-emerald-700', PROCESSED: 'bg-emerald-50 text-emerald-700',
    PENDING: 'bg-amber-50 text-amber-700', ON_LEAVE: 'bg-blue-50 text-blue-700',
    LEAVE: 'bg-blue-50 text-blue-700', WEEKLY_OFF: 'bg-slate-100 text-slate-600',
    ABSENT: 'bg-red-50 text-red-700', REJECTED: 'bg-red-50 text-red-700',
    EXITED: 'bg-slate-100 text-slate-600', CANCELLED: 'bg-slate-100 text-slate-600',
    OPEN: 'bg-blue-50 text-blue-700',
  };
  return <Badge className={`border-0 ${styles[value] ?? 'bg-slate-100 text-slate-700'}`}>{value.replace(/_/g, ' ')}</Badge>;
}

export function EmptyTable({ text = 'No records match these filters.' }: { text?: string }) {
  return <div className="py-12 text-center text-sm text-slate-500">{text}</div>;
}

export function Pagination({
  page, pages, onChange,
}: { page: number; pages: number; onChange: (page: number) => void }) {
  if (pages <= 1) return null;
  return <div className="flex items-center justify-between border-t px-4 py-3 text-xs text-slate-500">
    <span>Page {page} of {pages}</span>
    <div className="flex gap-2">
      <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>Previous</Button>
      <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>Next</Button>
    </div>
  </div>;
}
