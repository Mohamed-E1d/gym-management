'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { ListPage } from '@/components/list-page';
import { StatusBadge } from '@/components/ui/badge';
import { formatDate, formatMoney } from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { useLocale } from '@/lib/i18n';
import { enumText } from '@/components/display';

export default function EarningsPage() {
  const { t } = useLocale();
  const { data, error, loading, reload } = useApi<{ data: any }>('/api/v1/trainer/earnings');
  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <EmptyState />;
  const commissions = (data.data.commissions as any[]).map((c) => ({ ...c }));
  return (
    <section>
      <h1 className="mb-5 text-2xl font-extrabold">{t('app.earnings_9cf106')}</h1>
      {commissions.length === 0 ? (
        <EmptyState text={t('app.no_commissions_yet_complete_a_f70a24')} />
      ) : (
        <div className="grid gap-3">
          {commissions.map((c) => (
            <div key={c.id} className="flex items-center justify-between rounded-2xl border border-border bg-surface p-4 text-sm">
              <span>{c.session.member.name} · {<bdi dir="ltr">{formatDate(c.createdAt)}</bdi>}</span>
              <span className="flex items-center gap-3">
                <strong className="tabular-nums"><bdi dir="ltr">{formatMoney(c.amount)}</bdi></strong>
                <StatusBadge status={c.status} />
              </span>
            </div>
          ))}
        </div>
      )}
      <h2 className="mb-3 mt-8 text-xl font-bold">{t('app.payouts_43762a')}</h2>
      {(data.data.payouts as any[]).length === 0 ? (
        <p className="text-muted">{t('app.no_payouts_yet_e3a5b8')}</p>
      ) : (
        <ul className="grid gap-2 text-sm">
          {(data.data.payouts as any[]).map((p) => (
            <li key={p.id} className="flex justify-between rounded-2xl border border-border bg-surface p-4">
              <span><bdi dir="ltr">{formatDate(p.paidAt)}</bdi> · {enumText(t, p.method)}</span>
              <strong className="tabular-nums"><bdi dir="ltr">{formatMoney(p.totalAmount)}</bdi></strong>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
