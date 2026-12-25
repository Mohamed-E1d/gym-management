'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */

import { KpiCard } from '@/components/list-page';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Card } from '@/components/ui/card';
import { useApi } from '@/lib/use-api';
import { formatDate, formatMoney } from '@/lib/format';
import { MessageCircle, Phone } from 'lucide-react';
import { StatusBadge } from '@/components/ui/badge';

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
  const { data, error, loading, reload } = useApi<{ data: any[] }>('/api/v1/admin/memberships/expiring?days=7');
  const rows = data?.data ?? [];
  return (
    <Card className="mt-6">
      <h2 className="font-bold">Expiring this week</h2>
      <p className="mt-1 text-sm text-muted">A quick call or WhatsApp now saves a renewal later.</p>
      <div className="mt-4">
        {loading ? <LoadingState />
          : error ? <ErrorState message={error} onRetry={reload} />
          : rows.length === 0 ? <p className="text-muted">Nobody expires in the next 7 days. Quiet week.</p>
          : (
            <ul className="grid gap-2">
              {rows.map((r: any) => {
                const name = r.member?.name ?? r.name ?? 'Member';
                const phone = r.phone ?? r.member?.phone;
                const wa = r.whatsappUrl ?? (phone ? `https://wa.me/${String(phone).replace(/[^0-9]/g, '').replace(/^0/, '20')}` : null);
                return (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border px-4 py-2">
                    <div className="min-w-0">
                      <p className="font-semibold">{name}</p>
                      <p className="text-sm text-muted">{r.plan?.name ?? ''} · ends {formatDate(r.endDate)}</p>
                    </div>
                    {r.status && <StatusBadge status={r.status} />}
                    <span className="ms-auto flex gap-2">
                      {phone && <a href={`tel:${phone}`} aria-label={`Call ${name}`} className="grid min-h-11 min-w-11 place-items-center rounded-lg border border-border hover:border-primary"><Phone size={18} aria-hidden /></a>}
                      {wa && <a href={wa} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${name}`} className="grid min-h-11 min-w-11 place-items-center rounded-lg border border-border hover:border-primary"><MessageCircle size={18} aria-hidden /></a>}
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
          <p className="text-xs font-bold uppercase tracking-widest text-orange-400">IRON HOUSE · Front desk</p>
          <h1 className="mt-1 text-3xl font-extrabold uppercase">Dashboard</h1>
          <p className="mt-1 text-sm text-white/80">Members, money and today's floor — at a glance.</p>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <KpiCard label="Members" value={d.members} />
        <KpiCard label="Active memberships" value={d.activeMemberships} />
        <KpiCard label="Expiring in 7 days" value={d.expiringSoon} />
        <KpiCard label="Expired memberships" value={d.expiredMemberships} />
        <KpiCard label="Attendance today" value={d.todayAttendance} />
        <KpiCard label="Total revenue" value={formatMoney(d.totalRevenue)} />
      </div>
      <Card className="mt-6">
        <h2 className="mb-3 font-bold">Recent payments</h2>
        {d.recentPayments.length === 0 ? (
          <p className="text-muted">No payments yet.</p>
        ) : (
          <ul className="grid gap-2 text-sm">
            {d.recentPayments.map((p) => (
              <li key={p.id} className="flex justify-between gap-3">
                <span>{p.receiptNumber} · {p.method.replaceAll('_', ' ')}</span>
                <span className="font-semibold tabular-nums">{formatMoney(p.amount)} · {formatDate(p.paidAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <ExpiringThisWeek />
    </section>
  );
}
