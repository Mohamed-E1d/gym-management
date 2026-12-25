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
import { dataName } from '@/components/display';
import { FormDialog } from '@/components/crud';
import { Banner, dashError, useTxt } from '@/components/dashboard-shared';

export default function MemberTrainersPage() {
  const { locale, t } = useLocale();
  const x = useTxt();
  const router = useRouter();
  const { data, error, loading, reload } = useApi<{ data: { trainers: any[]; packages: any[] } }>(
    '/api/v1/member/pt/trainers',
  );
  const [message, setMessage] = useState('');
  const [messageTone, setMessageTone] = useState<'success' | 'danger'>('success');
  const [confirming, setConfirming] = useState<{ trainer: any; pkg: any; total: number } | null>(null);
  const [busy, setBusy] = useState(false);

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <EmptyState />;

  async function request(trainerId: string, packageId: string) {
    setMessage('');
    setBusy(true);
    try {
      const res = await api<any>('/api/v1/member/pt/request', {
        method: 'POST',
        body: JSON.stringify({ trainerId, packageId }),
      });
      const ptEnrollmentId = res.data?.id ?? res.id;
      if (ptEnrollmentId) {
        try { router.push(await startCheckout({ ptEnrollmentId })); return; }
        catch {
          // الباقة اتعملت ومستنية الدفع — الشراء ما فشلش، الدفع لسه ما بدأش
          setMessageTone('success');
          setMessage(x('الباقة اتطلبت ولسه مستنية الدفع. ادفعها من صفحة التدريب الخاص بتاعتك، وحصصك هتتفعل بعد الدفع الكامل.',
            'Package requested and awaiting payment. Pay it from your personal training page; sessions activate after full payment.'));
          return;
        }
      }
      setMessageTone('success');
      setMessage(t('app.package_requested_pay_for_it_a5718e'));
    } catch (err) {
      setMessageTone('danger');
      setMessage(dashError(err, locale));
    } finally { setBusy(false); setConfirming(null); }
  }

  return (
    <section>
      <h1 className="mb-2 text-2xl font-extrabold">{t('app.coaches_packages_bea4d2')}</h1>
      <p className="mb-6 text-muted">
        {t('app.train_on_your_own_with_f6202f')}</p>
      {message && <Banner tone={messageTone}>{message}</Banner>}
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
                      disabled={!trainer.acceptingClients || busy}
                      onClick={() => setConfirming({ trainer, pkg, total })}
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
      <FormDialog
        open={confirming !== null}
        title={x('تأكيد شراء باقة PT', 'Confirm PT package purchase')}
        description={confirming
          ? x(`هتشتري ${confirming.pkg.sessionCount} حصة مع ${confirming.trainer.user.name} بـ${formatMoney(confirming.total)}، صالحة ${confirming.pkg.validityDays} يوم. الخطوة الجاية الدفع أونلاين، والحصص هتتفعل بعد الدفع الكامل وتقدر تحجز مواعيدك من صفحة التدريب الخاص.`,
              `You are buying ${confirming.pkg.sessionCount} sessions with ${confirming.trainer.user.name} for ${formatMoney(confirming.total)}, valid ${confirming.pkg.validityDays} days. Next step is online payment; sessions activate after full payment and you book times from your PT page.`)
          : undefined}
        submitLabel={x('أكّد وادفع أونلاين', 'Confirm and pay online')}
        pendingLabel={x('بنجهّز الدفع…', 'Preparing payment…')}
        onClose={() => setConfirming(null)}
        onSubmit={async () => { if (confirming) await request(confirming.trainer.userId, confirming.pkg.id); }}
      >
        <p className="text-sm text-muted">
          {x('لو الدفع ما كملش، الباقة هتفضل «مستنية الدفع» وتقدر تدفعها بعدين من صفحة التدريب الخاص — مش هتتحسب عليك حصص قبل الدفع.',
            'If payment does not complete, the package stays “awaiting payment” and you can pay later from your PT page — no sessions are charged before payment.')}
        </p>
      </FormDialog>
    </section>
  );
}
