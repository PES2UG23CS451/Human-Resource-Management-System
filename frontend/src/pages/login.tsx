import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { LockKeyhole, UsersRound } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/field';

const schema = z.object({
  email: z.string().email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.'),
});
type Values = z.infer<typeof schema>;

export function LoginPage() {
  const { login, authError } = useAuth();
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '' },
  });
  const submit = handleSubmit(async (values) => {
    try { await login(values.email, values.password); }
    catch (error) { toast.error(error instanceof ApiError ? error.message : 'Unable to sign in. Check that the HRMS API is running.'); }
  });

  return <div className="grid min-h-screen lg:grid-cols-[1.05fr_.95fr]">
    <section className="relative hidden overflow-hidden bg-[#12233f] p-12 text-white lg:flex lg:flex-col lg:justify-between">
      <div className="absolute -right-36 -top-32 h-[440px] w-[440px] rounded-full border border-white/10" />
      <div className="absolute -right-16 -top-12 h-[280px] w-[280px] rounded-full border border-white/10" />
      <div className="relative flex items-center gap-3"><div className="grid h-11 w-11 place-items-center rounded-xl bg-blue-500 text-xl font-bold">P</div><div><div className="font-semibold">PeopleDesk</div><div className="text-xs text-blue-100/70">Human resources platform</div></div></div>
      <div className="relative max-w-xl">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-blue-100"><LockKeyhole size={13} />Secure company workspace</div>
        <h1 className="text-4xl font-semibold leading-tight tracking-tight">People operations,<br />connected and clear.</h1>
        <p className="mt-5 max-w-lg text-base leading-7 text-blue-100/75">A single workspace for employee records, attendance, leave, payroll controls, onboarding, and reporting.</p>
        <div className="mt-8 flex items-center gap-3 text-sm text-blue-100/80"><UsersRound size={17} /> Role-based access for HR administrators, HR executives, and employees.</div>
      </div>
      <div className="relative text-xs text-blue-100/50">PeopleDesk · HRMS</div>
    </section>
    <section className="grid place-items-center px-5 py-10">
      <Card className="w-full max-w-[440px] border-slate-200 shadow-lg">
        <CardHeader className="space-y-2 pb-3">
          <div className="mb-2 grid h-11 w-11 place-items-center rounded-xl bg-blue-50 font-bold text-blue-700 lg:hidden">P</div>
          <CardTitle className="text-2xl">Welcome back</CardTitle>
          <CardDescription>Sign in to your PeopleDesk account.</CardDescription>
        </CardHeader>
        <CardContent>
          {authError && <div role="alert" className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">Could not restore your sign-in session: {authError}</div>}
          <form onSubmit={submit} autoComplete="off" className="grid gap-4">
            <Field label="Work email" error={errors.email?.message}>
              <Input type="email" autoComplete="off" placeholder="you@company.com" {...register('email')} />
            </Field>
            <Field label="Password" error={errors.password?.message}>
              <Input type="password" autoComplete="new-password" placeholder="Enter your password" {...register('password')} />
            </Field>
            <Button type="submit" className="mt-2 w-full" disabled={isSubmitting}>{isSubmitting ? 'Signing in…' : 'Sign in securely'}</Button>
          </form>
        </CardContent>
      </Card>
    </section>
  </div>;
}
