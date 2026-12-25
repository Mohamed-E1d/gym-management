'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from 'next/link';
import { KpiCard } from '@/components/list-page';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Card } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/badge';
import { useApi } from '@/lib/use-api';
import { formatDate, formatDateTime } from '@/lib/format';
import { MemberQrCard } from '@/components/member-qr';
import { Notice } from '@/components/crud';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale } from '@/lib/i18n';

function PaidNotice() {
  const { t } = useLocale();
  const params = useSearchParams();
  return params.get('paid') ? <Notice>{t('app.payment_done_your_membership_is_b8b640')}</Notice> : null;
}
export default function MemberDashboard() {
  const { t } = useLocale();
  const { data, error, loading, reload } = useApi<{ data: any }>('/api/v1/member/dashboard');
  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <EmptyState />;
  const d = data.data;
  return (
    <section>
      <div className="photo-card relative mb-6 overflow-hidden rounded-2xl bg-charcoal text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/class.jpg" alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover opacity-55" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#171a21]/90 via-[#171a21]/55 to-transparent rtl:bg-gradient-to-l" aria-hidden />
        <div className="relative px-6 py-8">
          <p className="text-xs font-bold uppercase tracking-widest text-orange-400">IRON HOUSE</p>
          <h1 className="mt-1 text-3xl font-extrabold uppercase">{t('app.dashboard_2938c7')}</h1>
          <p className="mt-1 text-sm text-white/80">{t('app.show_your_qr_at_the_800a5d')}</p>
        </div>
      </div>
      <Suspense fallback={null}><PaidNotice /></Suspense>
      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard
          label={t('app.membership_77a3f5')}
          value={d.membership ? <StatusBadge status={d.membership.status} /> : t('app.none_6adf97')}
        />
        <KpiCard label={t('app.pt_sessions_remaining_dee04d')} value={d.remainingSessions ?? '—'} />
        <KpiCard
          label={t('app.next_session_8425cc')}
          value={d.nextSession ? <bdi dir="ltr">{formatDateTime(d.nextSession.startAt)}</bdi> : '—'}
        />
      </div>
      <Card className="mt-6">
        {d.membership ? (
          <p>
            {t('app.your_membership_is_active_until_0dd5f7')}{' '}<strong><bdi dir="ltr">{formatDate(d.membership.endDate)}</bdi></strong>.
            {d.ptEnrollment
              ? ` ${t('app.personal_training_with_until_4cd098', { v0: d.ptEnrollment.trainer.user.name, v1: formatDate(d.ptEnrollment.endsAt) })}`
              : ` ${t('app.add_a_personal_trainer_to_40432c')}`}
          </p>
        ) : (
          <p>
            {t('app.no_active_membership_a1be20')}{' '}
            <Link href="/plans" className="font-semibold text-primary-text">{t('app.choose_a_plan_c9504e')}</Link>{' '}
            {t('app.and_pay_online_to_activate_da6c4d')}</p>
        )}
        <p className="mt-3 text-sm text-muted">
          {t('app.cancellation_policy_cancel_more_than_df311f')}</p>
      </Card>
      <MemberQrCard />
    </section>
  );
}
