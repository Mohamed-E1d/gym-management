'use client';

import { KpiCard } from '@/components/list-page';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Card } from '@/components/ui/card';
import { useApi } from '@/lib/use-api';
import { formatDate, formatMoney } from '@/lib/format';

type Overview = {
  members: number;
  activeMemberships: number;
  expiringSoon: number;
  expiredMemberships: number;
  todayAttendance: number;
  totalRevenue: string;
  recentPayments: { id: string; receiptNumber: string; amount: string; method: string; paidAt: string }[];
};

export default function AdminDashboard() {
  const { data, error, loading, reload } = useApi<{ data: Overview }>('/api/v1/admin/reports/overview');
  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <EmptyState />;
  const d = data.data;
  return (
    <section>
      <h1 className="mb-5 text-2xl font-extrabold">Dashboard</h1>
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
    </section>
  );
}
