'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { ListPage } from '@/components/list-page';
import { StatusBadge } from '@/components/ui/badge';
import { formatDate, formatMoney } from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';

export default function EarningsPage() {
  const { data, error, loading, reload } = useApi<{ data: any }>('/api/v1/trainer/earnings');
  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <EmptyState />;
  const commissions = (data.data.commissions as any[]).map((c) => ({ ...c }));
  return (
    <section>
      <h1 className="mb-5 text-2xl font-extrabold">Earnings</h1>
      {commissions.length === 0 ? (
        <EmptyState text="No commissions yet. Complete a session to earn your first one." />
      ) : (
        <div className="grid gap-3">
          {commissions.map((c) => (
            <div key={c.id} className="flex items-center justify-between rounded-2xl border border-border bg-surface p-4 text-sm">
              <span>{c.session.member.name} · {formatDate(c.createdAt)}</span>
              <span className="flex items-center gap-3">
                <strong className="tabular-nums">{formatMoney(c.amount)}</strong>
                <StatusBadge status={c.status} />
              </span>
            </div>
          ))}
        </div>
      )}
      <h2 className="mb-3 mt-8 text-xl font-bold">Payouts</h2>
      {(data.data.payouts as any[]).length === 0 ? (
        <p className="text-muted">No payouts yet.</p>
      ) : (
        <ul className="grid gap-2 text-sm">
          {(data.data.payouts as any[]).map((p) => (
            <li key={p.id} className="flex justify-between rounded-2xl border border-border bg-surface p-4">
              <span>{formatDate(p.paidAt)} · {p.method.replaceAll('_', ' ')}</span>
              <strong className="tabular-nums">{formatMoney(p.totalAmount)}</strong>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
