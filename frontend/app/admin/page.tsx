'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { KpiCard } from '@/components/list-page';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Card } from '@/components/ui/card';
import { useApi } from '@/lib/use-api';
import { formatDate, formatMoney, formatTime } from '@/lib/format';
import { LogIn, MessageCircle, Phone } from 'lucide-react';
import { useLocale } from '@/lib/i18n';
import { dataName, enumText } from '@/components/display';
import { api } from '@/lib/api';
import { apiListAll, isTodayCairo, useTxt } from '@/components/dashboard-shared';

const METHODS = ['CASH', 'CARD_POS', 'INSTAPAY', 'BANK_TRANSFER'];

// كاش النهارده ومين جوه: من الـAPI الحالي (مدفوعات + حضور) بتوقيت القاهرة.
function TodayDesk() {
  const { t } = useLocale();
  const x = useTxt();
  const [state, setState] = useState<'loading' | 'idle' | 'error'>('loading');
  const [byMethod, setByMethod] = useState<Record<string, number>>({});
  const [refundsToday, setRefundsToday] = useState(0);
  const [paymentsToday, setPaymentsToday] = useState(0);
  const [inside, setInside] = useState<any[]>([]);
  const [truncated, setTruncated] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [payments, attendance] = await Promise.all([
          apiListAll('/api/v1/admin/payments'),
          api<any>('/api/v1/admin/attendance?pageSize=1'),
        ]);
        if (cancelled) return;
        const today = payments.rows.filter(
          (pay) => isTodayCairo(pay.paidAt) && ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(pay.status),
        );
        const sums: Record<string, number> = {};
        let refunds = 0;
        for (const pay of today) {
          sums[pay.method] = (sums[pay.method] ?? 0) + Number(pay.amount);
          for (const r of pay.refunds ?? []) if (isTodayCairo(r.createdAt)) refunds += Number(r.amount);
        }
        setByMethod(sums);
        setRefundsToday(refunds);
        setPaymentsToday(today.length);
        setTruncated(payments.truncated);
        setInside(Array.isArray(attendance.currentlyIn) ? attendance.currentlyIn : []);
        setState('idle');
      } catch { if (!cancelled) setState('error'); }
    })();
    return () => { cancelled = true; };
  }, []);

  const gross = Object.values(byMethod).reduce((sum, v) => sum + v, 0);
  return (
    <div className="mt-6 grid gap-4 lg:grid-cols-2">
      <Card>
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="font-bold">{x('فلوس النهارده', "Today's money")}</h2>
          <span className="text-sm text-muted">{paymentsToday} {x('دفعة', 'payments')}</span>
          <Link href="/admin/reports" className="ms-auto text-sm font-semibold text-primary-text underline">
            {x('التقارير وتقفيل اليوم', 'Reports & day closing')}
          </Link>
        </div>
        {state === 'loading' ? <p className="mt-3 text-sm text-muted" aria-busy="true">{t('common.loading')}</p>
          : state === 'error' ? <p role="alert" className="mt-3 text-sm font-semibold text-danger-text">{x('ما قدرناش نجيب مدفوعات النهارده.', "Couldn't load today's payments.")}</p>
          : (
            <>
              <p className="mt-3 text-3xl font-extrabold tabular-nums">
                <bdi dir="ltr">{formatMoney(gross - refundsToday)}</bdi>
                <span className="ms-2 text-sm font-semibold text-muted">{x('صافي النهارده', 'net today')}</span>
              </p>
              <ul className="mt-3 grid gap-1.5 text-sm">
                {METHODS.map((m) => (
                  <li key={m} className="flex justify-between gap-3">
                    <span className={m === 'CASH' ? 'font-bold' : 'text-muted'}>
                      {enumText(t, m)}{m === 'CASH' ? ` · ${x('في الدرج', 'in the drawer')}` : ''}
                    </span>
                    <span className="font-semibold tabular-nums"><bdi dir="ltr">{formatMoney(byMethod[m] ?? 0)}</bdi></span>
                  </li>
                ))}
                <li className="flex justify-between gap-3 border-t border-border pt-1.5">
                  <span className="text-muted">{x('استرجاعات النهارده', "Today's refunds")}</span>
                  <span className="font-semibold tabular-nums text-danger-text"><bdi dir="ltr">− {formatMoney(refundsToday)}</bdi></span>
                </li>
                <li className="flex justify-between gap-3">
                  <span className="font-bold">{x('الكاش المتوقع في الدرج', 'Expected cash in drawer')}</span>
                  <span className="font-extrabold tabular-nums"><bdi dir="ltr">{formatMoney(byMethod.CASH ?? 0)}</bdi></span>
                </li>
              </ul>
              {truncated && (
                <p className="mt-2 text-xs font-semibold text-warning-text">
                  {x('الأرقام من أحدث المدفوعات المحمّلة — راجع التقارير للرقم النهائي.', 'Figures from the latest loaded payments — check Reports for the final number.')}
                </p>
              )}
            </>
          )}
      </Card>
      <Card>
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="font-bold">{x('مين جوه دلوقتي', 'Who is inside now')}</h2>
          <span className="rounded-full bg-success/15 px-2.5 py-0.5 text-xs font-bold text-success-text">{inside.length}</span>
          <Link href="/admin/attendance" className="ms-auto text-sm font-semibold text-primary-text underline">
            {x('الحضور والمسح', 'Attendance & scanning')}
          </Link>
        </div>
        {state === 'loading' ? <p className="mt-3 text-sm text-muted" aria-busy="true">{t('common.loading')}</p>
          : inside.length === 0 ? <p className="mt-3 text-sm text-muted">{x('مفيش حد جوه دلوقتي.', 'Nobody is inside right now.')}</p>
          : (
            <ul className="mt-3 grid max-h-72 gap-2 overflow-y-auto">
              {inside.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border px-3 py-2">
                  <span className="grid size-8 place-items-center rounded-full bg-success/15 text-success-text"><LogIn size={16} aria-hidden /></span>
                  <div className="min-w-0">
                    <p className="font-semibold">{row.member?.name ?? '—'}</p>
                    <p className="text-xs text-muted">{x('دخل', 'In since')} <bdi dir="ltr">{formatTime(row.checkInAt)}</bdi></p>
                  </div>
                </li>
              ))}
            </ul>
          )}
      </Card>
    </div>
  );
}

type Overview = {
  members: number;
  activeMemberships: number;
  expiringSoon: number;
  expiredMemberships: number;
  todayAttendance: number;
  totalRevenue: string;
  recentPayments: { id: string; receiptNumber: string; amount: string; method: string; paidAt: string }[];
};

function ExpiringThisWeek() {
  const { t } = useLocale();
  const x = useTxt();
  const { data, error, loading, reload } = useApi<{ data: any[] }>('/api/v1/admin/memberships/expiring?days=7');
  const rows = data?.data ?? [];
  return (
    <Card className="mt-6">
      <h2 className="font-bold">{t('app.expiring_this_week_de6d4f')}</h2>
      <p className="mt-1 text-sm text-muted">{t('app.a_quick_call_or_whatsapp_19ee3e')}</p>
      <div className="mt-4">
        {loading ? <LoadingState />
          : error ? <ErrorState message={error} onRetry={reload} />
          : rows.length === 0 ? <p className="text-muted">{t('app.nobody_expires_in_the_next_b28169')}</p>
          : (
            <ul className="grid gap-2">
              {rows.map((r: any) => {
                const name = r.memberName ?? r.member?.name ?? r.name ?? t('app.member_858ba4');
                const phone = r.phone ?? r.member?.phone;
                const wa = r.whatsappUrl ?? (phone ? `https://wa.me/${String(phone).replace(/[^0-9]/g, '').replace(/^0/, '20')}` : null);
                return (
                  <li key={r.membershipId ?? r.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border px-4 py-2">
                    <div className="min-w-0">
                      <p className="font-semibold">{name}</p>
                      <p className="text-sm text-muted">{dataName(t, r.planName ?? r.plan?.name)} {' '}{t('app.ends_74ba39')}{' '}<bdi dir="ltr">{formatDate(r.endDate)}</bdi>{typeof r.daysLeft === 'number' ? ` · ${x(`فاضل ${r.daysLeft} يوم`, `${r.daysLeft} days left`)}` : ''}</p>
                    </div>
                    <span className="ms-auto flex gap-2">
                      <Link href="/admin/reception" className="inline-flex min-h-11 items-center rounded-lg border border-border px-3 text-sm font-semibold hover:border-primary">{x('تجديد', 'Renew')}</Link>
                      {phone && <a href={`tel:${phone}`} aria-label={t('app.call_0703e5', { v0: name })} className="grid min-h-11 min-w-11 place-items-center rounded-lg border border-border hover:border-primary"><Phone size={18} aria-hidden /></a>}
                      {wa && <a href={wa} target="_blank" rel="noreferrer" aria-label={t('app.whatsapp_833141', { v0: name })} className="grid min-h-11 min-w-11 place-items-center rounded-lg border border-border hover:border-primary"><MessageCircle size={18} aria-hidden /></a>}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
      </div>
    </Card>
  );
}

export default function AdminDashboard() {
  const { t } = useLocale();
  const x = useTxt();
  const { data, error, loading, reload } = useApi<{ data: Overview }>('/api/v1/admin/reports/overview');
  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <EmptyState />;
  const d = data.data;
  return (
    <section>
      <div className="photo-card relative mb-6 overflow-hidden rounded-2xl bg-charcoal text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/hero.jpg" alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover opacity-50" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#171a21]/90 via-[#171a21]/55 to-transparent rtl:bg-gradient-to-l" aria-hidden />
        <div className="relative px-6 py-8">
          <p className="text-xs font-bold uppercase tracking-widest text-orange-400">{t('app.iron_house_front_desk_b496da')}</p>
          <h1 className="mt-1 text-3xl font-extrabold uppercase">{t('app.dashboard_2938c7')}</h1>
          <p className="mt-1 text-sm text-white/80">{t('app.members_money_and_today_s_813059')}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/admin/reception" className="inline-flex min-h-11 items-center rounded-lg bg-primary px-5 text-sm font-bold text-primary-foreground hover:opacity-90">
              {x('اشتراك / تجديد ودفع', 'New / renewal & payment')}
            </Link>
            <Link href="/admin/attendance" className="inline-flex min-h-11 items-center rounded-lg border border-white/40 px-5 text-sm font-bold text-white hover:bg-white/10">
              {x('مسح دخول/خروج', 'Scan check-in/out')}
            </Link>
          </div>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <KpiCard label={t('app.members_ef5353')} value={d.members} />
        <KpiCard label={t('app.active_memberships_b1a502')} value={d.activeMemberships} />
        <KpiCard label={t('app.expiring_in_7_days_0e4de1')} value={d.expiringSoon} />
        <KpiCard label={t('app.expired_memberships_4a0bc8')} value={d.expiredMemberships} />
        <KpiCard label={t('app.attendance_today_bfcbe4')} value={d.todayAttendance} />
        <KpiCard label={t('app.total_revenue_65d238')} value={<bdi dir="ltr">{formatMoney(d.totalRevenue)}</bdi>} />
      </div>
      <TodayDesk />
      <Card className="mt-6">
        <h2 className="mb-3 font-bold">{t('app.recent_payments_305498')}</h2>
        {(d.recentPayments ?? []).length === 0 ? (
          <p className="text-muted">{t('app.no_payments_yet_7e4e24')}</p>
        ) : (
          <ul className="grid gap-2 text-sm">
            {d.recentPayments.map((p) => (
              <li key={p.id} className="flex justify-between gap-3">
                <span><bdi dir="ltr">{p.receiptNumber}</bdi> · {enumText(t, p.method)}</span>
                <span className="font-semibold tabular-nums"><bdi dir="ltr">{formatMoney(p.amount)}</bdi> · {<bdi dir="ltr">{formatDate(p.paidAt)}</bdi>}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <ExpiringThisWeek />
    </section>
  );
}
