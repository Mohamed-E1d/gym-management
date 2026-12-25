'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */

import { KpiCard } from '@/components/list-page';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Card } from '@/components/ui/card';
import { useApi } from '@/lib/use-api';
import { formatDate, formatMoney } from '@/lib/format';
import { MessageCircle, Phone } from 'lucide-react';
import { StatusBadge } from '@/components/ui/badge';
import { useLocale } from '@/lib/i18n';
import { dataName, enumText } from '@/components/display';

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
                const name = r.member?.name ?? r.name ?? t('app.member_858ba4');
                const phone = r.phone ?? r.member?.phone;
                const wa = r.whatsappUrl ?? (phone ? `https://wa.me/${String(phone).replace(/[^0-9]/g, '').replace(/^0/, '20')}` : null);
                return (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border px-4 py-2">
                    <div className="min-w-0">
                      <p className="font-semibold">{name}</p>
                      <p className="text-sm text-muted">{dataName(t, r.plan?.name)} {' '}{t('app.ends_74ba39')}{' '}<bdi dir="ltr">{formatDate(r.endDate)}</bdi></p>
                    </div>
                    {r.status && <StatusBadge status={r.status} />}
                    <span className="ms-auto flex gap-2">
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
      <Card className="mt-6">
        <h2 className="mb-3 font-bold">{t('app.recent_payments_305498')}</h2>
        {d.recentPayments.length === 0 ? (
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
