'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { PublicFooter, PublicNav } from '@/components/public-nav';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { api, startCheckout } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { formatMoney } from '@/lib/format';
import { useLocale } from '@/lib/i18n';
import { planTitle } from '@/components/public-labels';

function SignupForm() {
  const { t, locale } = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  const plans = useApi<{ data: any[] }>('/api/v1/public/plans');
  const [step, setStep] = useState<'account' | 'plan'>('account');
  const [form, setForm] = useState({ name: '', email: '', password: '', phone: '' });
  const [planId, setPlanId] = useState(params.get('planId') ?? '');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function createAccount(event: FormEvent) {
    event.preventDefault(); setPending(true); setError('');
    try {
      await api('/api/v1/auth/signup', { method: 'POST', body: JSON.stringify(form) });
      setStep('plan');
    } catch (err) { setError(err instanceof Error ? err.message : t('common.error')); }
    finally { setPending(false); }
  }

  async function pay() {
    if (!planId) { setError(t('auth.choosePlan')); return; }
    setPending(true); setError('');
    try {
      const res = await api<any>('/api/v1/member/membership/request', { method: 'POST', body: JSON.stringify({ planId }) });
      const membershipId = res.data?.id ?? res.id;
      if (!membershipId) throw new Error(t('common.error'));
      router.push(await startCheckout({ membershipId }));
    } catch (err) { setError(err instanceof Error ? err.message : t('common.error')); setPending(false); }
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-14">
      <Card>
        {step === 'account' ? (
          <>
            <h1 className="text-3xl font-extrabold">{t('auth.signupTitle')}</h1>
            <p className="mb-6 mt-1 text-muted">{t('auth.signupText')}</p>
            <form onSubmit={createAccount} className="grid gap-4">
              <div><Label htmlFor="name">{t('auth.name')}</Label>
                <Input id="name" required minLength={2} autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div><Label htmlFor="email">{t('auth.email')}</Label>
                <Input id="email" type="email" required autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
              <div><Label htmlFor="phone">{t('auth.phone')}</Label>
                <Input id="phone" type="tel" required autoComplete="tel" placeholder="01xxxxxxxxx" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
              <div><Label htmlFor="password">{t('auth.password')}</Label>
                <Input id="password" type="password" required minLength={8} autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></div>
              {error && <p role="alert" className="rounded-lg bg-danger/10 p-3 text-sm font-semibold text-danger-text">{error}</p>}
              <Button type="submit" disabled={pending}>{pending ? t('common.loading') : t('auth.createAccount')}</Button>
            </form>
            <p className="mt-4 text-sm">{t('auth.haveAccount')}{' '}
              <Link href="/login" className="inline-flex min-h-11 items-center font-semibold text-primary-text">{t('auth.signIn')}</Link></p>
          </>
        ) : (
          <>
            <h1 className="text-3xl font-extrabold">{t('auth.choosePlan')}</h1>
            <p className="mb-6 mt-1 text-muted">{t('auth.choosePlanText')}</p>
            {plans.loading ? <LoadingState /> : plans.error ? <ErrorState message={plans.error} onRetry={plans.reload} />
              : !plans.data?.data.length ? <EmptyState />
              : (
                <div className="grid gap-3" role="radiogroup" aria-label={t('auth.choosePlan')}>
                  {plans.data.data.map((plan) => (
                    <label key={plan.id} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border p-4 ${planId === plan.id ? 'border-primary bg-primary/5' : 'border-border'}`}>
                      <input type="radio" name="plan" className="size-5 accent-[var(--primary)]" checked={planId === plan.id} onChange={() => setPlanId(plan.id)} />
                      <span className="font-bold">{planTitle(plan, t, locale)}</span>
                      <span className="text-muted">{plan.durationDays} {t('common.days')}</span>
                      <span className="ms-auto font-extrabold tabular-nums">{formatMoney(plan.price)}</span>
                    </label>
                  ))}
                </div>
              )}
            {error && <p role="alert" className="mt-4 rounded-lg bg-danger/10 p-3 text-sm font-semibold text-danger-text">{error}</p>}
            <div className="mt-6 flex flex-wrap gap-3">
              <Button onClick={() => void pay()} disabled={pending || !planId}>{pending ? t('common.loading') : t('auth.payOnline')}</Button>
              <Button variant="outline" onClick={() => router.push('/member')}>{t('auth.skipForNow')}</Button>
            </div>
          </>
        )}
      </Card>
    </main>
  );
}

export default function SignupPage() {
  return (<><PublicNav /><Suspense fallback={<main className="mx-auto max-w-xl px-4 py-14"><LoadingState /></main>}><SignupForm /></Suspense><PublicFooter /></>);
}
