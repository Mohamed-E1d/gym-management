'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { PublicFooter, PublicNav } from '@/components/public-nav';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { LoadingState } from '@/components/states';
import { api } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { useLocale } from '@/lib/i18n';

function Sandbox() {
  const { t } = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  const paymentId = params.get('paymentId') ?? '';
  const amount = params.get('amount');
  const [pending, setPending] = useState<'' | 'success' | 'failed'>('');
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState('');

  async function simulate(result: 'success' | 'failed') {
    setPending(result); setError(''); setFailed(false);
    try {
      await api('/api/v1/member/checkout/simulate', { method: 'POST', body: JSON.stringify({ paymentId, result }) });
      if (result === 'success') router.replace('/member?paid=1');
      else { setFailed(true); setPending(''); }
    } catch (err) { setError(err instanceof Error ? err.message : t('common.error')); setPending(''); }
  }

  return (
    <main className="mx-auto max-w-md px-4 py-14">
      <Card className="text-center">
        <h1 className="text-3xl font-extrabold">{t('checkout.title')}</h1>
        <p className="mt-2 text-sm text-muted">{t('checkout.sandboxNote')}</p>
        <p className="mt-6 text-sm font-semibold text-muted">{t('checkout.amount')}</p>
        <p className="text-4xl font-extrabold tabular-nums">{amount ? formatMoney(amount) : '—'}</p>
        {failed && <p role="alert" className="mt-4 rounded-lg bg-danger/10 p-3 text-sm font-semibold text-danger-text">{t('checkout.failed')}</p>}
        {error && <p role="alert" className="mt-4 rounded-lg bg-danger/10 p-3 text-sm font-semibold text-danger-text">{error}</p>}
        <div className="mt-6 grid gap-3">
          <Button onClick={() => void simulate('success')} disabled={!paymentId || pending !== ''}>
            {pending === 'success' ? t('common.loading') : t('checkout.paySuccess')}
          </Button>
          <Button variant="outline" onClick={() => void simulate('failed')} disabled={!paymentId || pending !== ''}>
            {pending === 'failed' ? t('common.loading') : t('checkout.payFailed')}
          </Button>
          <Link href="/member" className="inline-flex min-h-11 items-center justify-center font-semibold text-primary-text">{t('checkout.back')}</Link>
        </div>
      </Card>
    </main>
  );
}

export default function Page() {
  return (<><PublicNav /><Suspense fallback={<main className="mx-auto max-w-md px-4 py-14"><LoadingState /></main>}><Sandbox /></Suspense><PublicFooter /></>);
}
