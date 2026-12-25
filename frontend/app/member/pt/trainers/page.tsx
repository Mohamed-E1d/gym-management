'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { api, startCheckout } from '@/lib/api';
import { useRouter } from 'next/navigation';
import { useApi } from '@/lib/use-api';
import { formatMoney } from '@/lib/format';
import { useLocale } from '@/lib/i18n';
import { dataName, errorText } from '@/components/display';

export default function MemberTrainersPage() {
  const { locale, t } = useLocale();
  const router = useRouter();
  const { data, error, loading, reload } = useApi<{ data: { trainers: any[]; packages: any[] } }>(
    '/api/v1/member/pt/trainers',
  );
  const [message, setMessage] = useState('');

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <EmptyState />;

  async function request(trainerId: string, packageId: string) {
    setMessage('');
    try {
      const res = await api<any>('/api/v1/member/pt/request', {
        method: 'POST',
        body: JSON.stringify({ trainerId, packageId }),
      });
      const ptEnrollmentId = res.data?.id ?? res.id;
      if (ptEnrollmentId) { router.push(await startCheckout({ ptEnrollmentId })); return; }
      setMessage(t('app.package_requested_pay_for_it_a5718e'));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : t('app.request_failed_b3e1f3'));
    }
  }

  return (
    <section>
      <h1 className="mb-2 text-2xl font-extrabold">{t('app.coaches_packages_bea4d2')}</h1>
      <p className="mb-6 text-muted">
        {t('app.train_on_your_own_with_f6202f')}</p>
      {message && <p className="mb-4 rounded-lg bg-surface p-3 font-semibold">{errorText(t, locale, message)}</p>}
      <div className="grid gap-4 md:grid-cols-2">
        {data.data.trainers.map((trainer) => (
          <Card key={trainer.userId}>
            <h2 className="font-bold">{trainer.user.name}</h2>
            <p className="text-sm text-muted">
              {dataName(t, trainer.specialization)} · {trainer.experienceYears} {' '}{t('app.years_4d3565')}{' '}
              {<bdi dir="ltr">{formatMoney(trainer.sessionPrice)}</bdi>} {' '}{t('app.session_303dd5')}</p>
            <div className="mt-4 grid gap-2">
              {data.data.packages.map((pkg) => {
                const total =
                  Number(trainer.sessionPrice) * pkg.sessionCount * (1 - Number(pkg.discountPercent) / 100);
                return (
                  <div key={pkg.id} className="flex items-center justify-between gap-3 text-sm">
                    <span>
                      {pkg.sessionCount} {' '}{t('app.sessions_bc96d9')}{' '}<bdi dir="ltr">{formatMoney(total)}</bdi>
                      {Number(pkg.discountPercent) > 0 && ` ${t('app.save_04b11d', { v0: Number(pkg.discountPercent) })}`}
                    </span>
                    <Button
                      variant="outline"
                      disabled={!trainer.acceptingClients}
                      onClick={() => request(trainer.userId, pkg.id)}
                    >
                      {t('app.buy_pay_online_d782e9')}</Button>
                  </div>
                );
              })}
            </div>
            {!trainer.acceptingClients && (
              <p className="mt-2 text-sm font-semibold text-danger-text">{t('app.fully_booked_076cab')}</p>
            )}
          </Card>
        ))}
      </div>
    </section>
  );
}
