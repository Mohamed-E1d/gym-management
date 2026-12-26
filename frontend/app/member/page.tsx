'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from 'next/link';
import { CalendarCheck, Dumbbell, RefreshCw } from 'lucide-react';
import { KpiCard } from '@/components/list-page';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Card } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/badge';
import { useApi } from '@/lib/use-api';
import { formatDate, formatDateTime } from '@/lib/format';
import { MemberQrCard } from '@/components/member-qr';
import { Banner, daysLeft, daysLeftText, useTxt } from '@/components/dashboard-shared';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale } from '@/lib/i18n';

// رسالة ما بعد الدفع لازم تقول اللي اتفعّل فعلًا: عضوية ولا باقة PT ولا لسه.
function PaidNotice({ d }: { d: any }) {
  const x = useTxt();
  const params = useSearchParams();
  if (!params.get('paid')) return null;
  const parts: string[] = [];
  if (d.membership) parts.push(x(`عضويتك شغالة لحد ${formatDate(d.membership.endDate)}`, `your membership is active until ${formatDate(d.membership.endDate)}`));
  if (d.ptEnrollment) {
    parts.push(x(
      `باقة الـPT مع ${d.ptEnrollment.trainer?.user?.name ?? ''} جاهزة للحجز (${d.remainingSessions ?? '—'} حصة فاضلة)`,
      `your PT package with ${d.ptEnrollment.trainer?.user?.name ?? ''} is ready to book (${d.remainingSessions ?? '—'} sessions left)`,
    ));
  }
  return (
    <Banner tone="success">
      {parts.length
        ? `${x('الدفع تم', 'Payment done')} — ${parts.join(x('، و', ', and '))}.`
        : x(
            'الدفع اتسجّل. لو لسه مش شايف التفعيل هنا، حدّث الصفحة أو راجع الاستقبال برقم الإيصال من صفحة المدفوعات.',
            'Payment recorded. If activation is not showing yet, refresh or check with the front desk using your receipt number on the Payments page.',
          )}
    </Banner>
  );
}

export default function MemberDashboard() {
  const { locale, t } = useLocale();
  const x = useTxt();
  const { data, error, loading, reload } = useApi<{ data: any }>('/api/v1/member/dashboard');
  // الحجوزات القائمة عشان عداد PT يبين المتاح فعلًا مش الفاضل قبل الحجز
  const ptSessions = useApi<{ data: any[] }>('/api/v1/member/pt/sessions');
  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <EmptyState />;
  const d = data.data ?? {};
  const bookedPt = (ptSessions.data?.data ?? []).filter(
    (s) => s.status === 'BOOKED' && new Date(s.startAt) > new Date()
      && (!d.ptEnrollment?.id
        || !(s.enrollmentId ?? s.ptEnrollmentId ?? s.enrollment?.id)
        || (s.enrollmentId ?? s.ptEnrollmentId ?? s.enrollment?.id) === d.ptEnrollment.id),
  ).length;
  const availablePt = d.availableSessions !== null && d.availableSessions !== undefined
    ? Number(d.availableSessions)
    : d.remainingSessions === null || d.remainingSessions === undefined
      ? null
      : Math.max(0, Number(d.remainingSessions) - bookedPt);
  const left = d.membership ? daysLeft(d.membership.endDate) : null;
  const expiring = left !== null && left <= 7;
  // الفعل الأساسي حسب الحالة: تجديد لو مفيش/قربت تخلص، حجز PT لو عنده حصص، وإلا كلاس
  const primary = !d.membership || expiring
    ? { href: '/member/membership', label: d.membership ? x('جدّد عضويتك', 'Renew membership') : x('اشترك وادفع دلوقتي', 'Join and pay now'), icon: <RefreshCw size={18} aria-hidden /> }
    : (availablePt ?? 0) > 0
      ? { href: '/member/pt', label: x('احجز حصة PT', 'Book a PT session'), icon: <Dumbbell size={18} aria-hidden /> }
      : { href: '/member/classes', label: x('احجز كلاس', 'Book a class'), icon: <CalendarCheck size={18} aria-hidden /> };

  return (
    <section>
      <div className="photo-card relative mb-6 overflow-hidden rounded-2xl bg-charcoal text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/class.jpg" alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover opacity-55" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#171a21]/90 via-[#171a21]/55 to-transparent rtl:bg-gradient-to-l" aria-hidden />
        <div className="relative px-6 py-8">
          <p className="text-xs font-bold uppercase tracking-widest text-orange-400">IRON HOUSE</p>
          <h1 className="mt-1 text-3xl font-extrabold uppercase">{t('app.dashboard_2938c7')}</h1>
          <p className="mt-1 text-sm text-white/80">
            {d.membership
              ? `${x('عضويتك شغالة لحد', 'Membership active until')} ${formatDate(d.membership.endDate)} · ${daysLeftText(locale, d.membership.endDate)}`
              : x('مفيش عضوية شغالة — جدّد عشان كود الدخول يظهر وتقدر تدخل وتحجز.', 'No active membership — renew so your entry code appears and you can enter and book.')}
          </p>
          <Link
            href={primary.href}
            className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-bold text-primary-foreground hover:opacity-90"
          >
            {primary.icon}{primary.label}
          </Link>
        </div>
      </div>
      <Suspense fallback={null}><PaidNotice d={d} /></Suspense>
      {!d.membership && (
        <Banner tone="danger">
          {x('من غير عضوية شغالة: كود الدخول مخفي، وحجز الكلاسات والـPT هيترفض. ', 'Without an active membership: your entry code is hidden and class/PT booking will be refused. ')}
          <Link href="/member/membership" className="underline">{x('جدّد وادفع من هنا', 'Renew and pay here')}</Link>
        </Banner>
      )}
      {expiring && d.membership && (
        <Banner tone="warning">
          {x(`عضويتك ${daysLeftText(locale, d.membership.endDate)} (بتخلص ${formatDate(d.membership.endDate)}). جدّد بدري والفترة الجديدة هتبدأ بعد ما الحالية تخلص.`,
            `Your membership has ${daysLeftText(locale, d.membership.endDate)} (ends ${formatDate(d.membership.endDate)}). Renew early and the new period starts after this one ends.`)}
        </Banner>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard
          label={t('app.membership_77a3f5')}
          value={d.membership ? <StatusBadge status={d.membership.effectiveStatus ?? d.membership.status} /> : t('app.none_6adf97')}
        />
        <KpiCard
          label={x('حصص PT المتاحة للحجز', 'PT sessions available to book')}
          value={availablePt === null ? '—' : bookedPt > 0 ? `${availablePt} (${bookedPt} ${x('محجوزة', 'booked')})` : availablePt}
        />
        <KpiCard
          label={t('app.next_session_8425cc')}
          value={d.nextSession ? <bdi dir="ltr">{formatDateTime(d.nextSession.startAt)}</bdi> : '—'}
        />
      </div>
      <Card className="mt-6">
        {d.membership ? (
          <p>
            {t('app.your_membership_is_active_until_0dd5f7')}{' '}<strong><bdi dir="ltr">{formatDate(d.membership.endDate)}</bdi></strong>
            {' '}({daysLeftText(locale, d.membership.endDate)}).
            {d.ptEnrollment
              ? ` ${t('app.personal_training_with_until_4cd098', { v0: d.ptEnrollment.trainer?.user?.name ?? '', v1: formatDate(d.ptEnrollment.endsAt) })}`
              : ` ${t('app.add_a_personal_trainer_to_40432c')}`}
          </p>
        ) : (
          <p>
            {t('app.no_active_membership_a1be20')}{' '}
            <Link href="/member/membership" className="font-semibold text-primary-text">{x('اختر خطة وادفع', 'Choose a plan and pay')}</Link>{' '}
            {t('app.and_pay_online_to_activate_da6c4d')}</p>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/member/classes" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-4 text-sm font-semibold hover:border-primary">
            <CalendarCheck size={16} aria-hidden />{x('كلاساتي والحجز', 'My classes & booking')}
          </Link>
          <Link href="/member/pt" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-4 text-sm font-semibold hover:border-primary">
            <Dumbbell size={16} aria-hidden />{x('حصص الـPT بتاعتي', 'My PT sessions')}
          </Link>
          <Link href="/member/payments" className="inline-flex min-h-11 items-center rounded-lg border border-border px-4 text-sm font-semibold hover:border-primary">
            {x('مدفوعاتي وإيصالاتي', 'My payments & receipts')}
          </Link>
        </div>
        <p className="mt-3 text-sm text-muted">
          {t('app.cancellation_policy_cancel_more_than_df311f')}</p>
      </Card>
      <MemberQrCard />
    </section>
  );
}
