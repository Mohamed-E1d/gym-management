'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { PublicFooter, PublicNav } from '@/components/public-nav';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { LoadingState } from '@/components/states';
import { api, ApiClientError } from '@/lib/api';
import { formatMoney, formatNumber } from '@/lib/format';
import { useLocale } from '@/lib/i18n';
import { dataName } from '@/components/display';

type Payment = {
  id: string;
  amount: string | number;
  membershipId?: string | null;
  ptEnrollmentId?: string | null;
};
type Membership = {
  id: string;
  plan?: { name: string; durationDays: number } | null;
};
type PtEnrollment = {
  id: string;
  package?: { name: string; sessionCount: number; validityDays: number } | null;
};
type Details = {
  amount: string | number;
  planName: string;
  durationDays: number;
  sessions?: number;
};

/**
 * تفاصيل الدفع الحقيقية من حساب العضو نفسه: الباك بيبعت paymentId بس في
 * رابط الـcheckout (المبلغ مش في الرابط)، فبنجيب العملية من
 * /member/payments وبعدين الخطة/الباقة ومدتها من العضوية أو اشتراك PT
 * المرتبط بيها — مش بنعرض رقم جاي من الـURL ممكن يكون غلط أو متعدّل.
 */
async function loadDetails(paymentId: string): Promise<Details | null> {
  const payments = await api<{ data: Payment[] }>('/api/v1/member/payments');
  const payment = payments.data?.find((p) => p.id === paymentId);
  if (!payment) return null;
  if (payment.membershipId) {
    const memberships = await api<{ data: Membership[] }>('/api/v1/member/membership');
    const membership = memberships.data?.find((m) => m.id === payment.membershipId);
    if (!membership?.plan) return null;
    return {
      amount: payment.amount,
      planName: membership.plan.name,
      durationDays: membership.plan.durationDays,
    };
  }
  if (payment.ptEnrollmentId) {
    const enrollments = await api<{ data: PtEnrollment[] }>('/api/v1/member/pt');
    const enrollment = enrollments.data?.find((e) => e.id === payment.ptEnrollmentId);
    if (!enrollment?.package) return null;
    return {
      amount: payment.amount,
      planName: enrollment.package.name,
      durationDays: enrollment.package.validityDays,
      sessions: enrollment.package.sessionCount,
    };
  }
  return null;
}

function Sandbox() {
  const { t } = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  const paymentId = params.get('paymentId') ?? '';
  const [details, setDetails] = useState<Details | null>(null);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'missing' | 'notFound' | 'error'>(
    paymentId ? 'loading' : 'missing',
  );
  const [pending, setPending] = useState<'' | 'success' | 'failed'>('');
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!paymentId) { setLoadState('missing'); return; }
    setLoadState('loading');
    try {
      const found = await loadDetails(paymentId);
      if (!found) { setLoadState('notFound'); return; }
      setDetails(found);
      setLoadState('ready');
    } catch {
      setLoadState('error');
    }
  }, [paymentId]);

  useEffect(() => { void load(); }, [load]);

  async function simulate(result: 'success' | 'failed') {
    setPending(result); setError(''); setFailed(false);
    try {
      await api('/api/v1/member/checkout/simulate', { method: 'POST', body: JSON.stringify({ paymentId, result }) });
      if (result === 'success') router.replace('/member?paid=1');
      else { setFailed(true); setPending(''); }
    } catch (err) {
      const code = err instanceof ApiClientError ? err.code : '';
      setError(
        code === 'SANDBOX_DISABLED' ? t('checkout.sandboxDisabled')
          : code === 'NOT_FOUND' || code === 'FORBIDDEN' ? t('checkout.notFound')
            : t('common.error'),
      );
      setPending('');
    }
  }

  return (
    <main className="mx-auto max-w-md px-4 py-14">
      <Card>
        <h1 className="text-center text-3xl font-extrabold">{t('checkout.title')}</h1>
        <p className="mt-2 text-center text-sm text-muted">{t('checkout.sandboxNote')}</p>

        {loadState === 'loading' && (
          <div className="mt-6" aria-busy="true" aria-label={t('checkout.loadingDetails')}>
            <LoadingState />
          </div>
        )}
        {loadState === 'missing' && (
          <p role="alert" className="mt-6 rounded-lg bg-danger/10 p-3 text-sm font-semibold leading-relaxed text-danger-text">
            {t('checkout.missingPayment')}
          </p>
        )}
        {loadState === 'notFound' && (
          <p role="alert" className="mt-6 rounded-lg bg-danger/10 p-3 text-sm font-semibold leading-relaxed text-danger-text">
            {t('checkout.notFound')}
          </p>
        )}
        {loadState === 'error' && (
          <div className="mt-6 grid gap-3">
            <p role="alert" className="rounded-lg bg-danger/10 p-3 text-sm font-semibold leading-relaxed text-danger-text">
              {t('checkout.detailsError')}
            </p>
            <Button variant="outline" onClick={() => void load()}>{t('common.retry')}</Button>
          </div>
        )}

        {loadState === 'ready' && details && (
          <>
            <dl className="mt-6 grid gap-3 rounded-xl border border-border p-4 text-start">
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-sm font-semibold text-muted">{t('checkout.plan')}</dt>
                <dd className="font-extrabold"><bdi>{dataName(t, details.planName)}</bdi></dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-sm font-semibold text-muted">{t('checkout.duration')}</dt>
                <dd className="font-extrabold tabular-nums">{formatNumber(details.durationDays)} {t('common.days')}</dd>
              </div>
              {details.sessions !== undefined && (
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-sm font-semibold text-muted">{t('checkout.sessionsCount')}</dt>
                  <dd className="font-extrabold tabular-nums">{formatNumber(details.sessions)}</dd>
                </div>
              )}
            </dl>
            <p className="mt-6 text-center text-sm font-semibold text-muted">{t('checkout.amount')}</p>
            <p className="text-center text-4xl font-extrabold tabular-nums">{formatMoney(details.amount)}</p>
            {failed && <p role="alert" className="mt-4 rounded-lg bg-danger/10 p-3 text-sm font-semibold text-danger-text">{t('checkout.failed')}</p>}
            {error && <p role="alert" className="mt-4 rounded-lg bg-danger/10 p-3 text-sm font-semibold text-danger-text">{error}</p>}
            <div className="mt-6 grid gap-3">
              <Button onClick={() => void simulate('success')} disabled={pending !== ''}>
                {pending === 'success' ? t('common.loading') : t('checkout.paySuccess')}
              </Button>
              <Button variant="outline" onClick={() => void simulate('failed')} disabled={pending !== ''}>
                {pending === 'failed' ? t('common.loading') : t('checkout.payFailed')}
              </Button>
            </div>
          </>
        )}

        <div className="mt-4 text-center">
          <Link href="/member" className="inline-flex min-h-11 items-center justify-center font-semibold text-primary-text">{t('checkout.back')}</Link>
        </div>
      </Card>
    </main>
  );
}

export default function Page() {
  return (<><PublicNav /><Suspense fallback={<main className="mx-auto max-w-md px-4 py-14"><LoadingState /></main>}><Sandbox /></Suspense><PublicFooter /></>);
}
