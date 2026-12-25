'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { KpiCard } from '@/components/list-page';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Card } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/badge';
import { useApi } from '@/lib/use-api';
import { formatDateTime, formatMoney } from '@/lib/format';

export default function TrainerDashboard() {
  const { data, error, loading, reload } = useApi<{ data: any }>('/api/v1/trainer/dashboard');
  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <EmptyState />;
  const d = data.data;
  return (
    <section>
      <h1 className="mb-5 text-2xl font-extrabold">Dashboard</h1>
      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard label="Sessions today" value={d.todaySessions.length} />
        <KpiCard label="Active clients" value={d.activeClients} />
        <KpiCard label="Pending commissions" value={formatMoney(d.pendingCommissions)} />
      </div>
      <Card className="mt-6">
        <h2 className="mb-3 font-bold">Today&apos;s sessions</h2>
        {d.todaySessions.length === 0 ? (
          <p className="text-muted">No sessions today.</p>
        ) : (
          <ul className="grid gap-2 text-sm">
            {d.todaySessions.map((s: any) => (
              <li key={s.id} className="flex items-center justify-between gap-3">
                <span>{s.member.name} · {formatDateTime(s.startAt)}</span>
                <StatusBadge status={s.status} />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}
