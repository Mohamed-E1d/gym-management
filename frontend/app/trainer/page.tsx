'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { KpiCard } from '@/components/list-page';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Card } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/badge';
import { useApi } from '@/lib/use-api';
import { formatDateTime, formatMoney } from '@/lib/format';
import { useLocale } from '@/lib/i18n';

export default function TrainerDashboard() {
  const { t } = useLocale();
  const { data, error, loading, reload } = useApi<{ data: any }>('/api/v1/trainer/dashboard');
  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <EmptyState />;
  const d = data.data;
  return (
    <section>
      <h1 className="mb-5 text-2xl font-extrabold">{t('app.dashboard_2938c7')}</h1>
      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard label={t('app.sessions_today_ab990a')} value={d.todaySessions.length} />
        <KpiCard label={t('app.active_clients_4806a6')} value={d.activeClients} />
        <KpiCard label={t('app.pending_commissions_b5e732')} value={<bdi dir="ltr">{formatMoney(d.pendingCommissions)}</bdi>} />
      </div>
      <Card className="mt-6">
        <h2 className="mb-3 font-bold">{t('app.today_apos_s_sessions_5dcccf')}</h2>
        {d.todaySessions.length === 0 ? (
          <p className="text-muted">{t('app.no_sessions_today_59ce25')}</p>
        ) : (
          <ul className="grid gap-2 text-sm">
            {d.todaySessions.map((s: any) => (
              <li key={s.id} className="flex items-center justify-between gap-3">
                <span>{s.member.name} · {<bdi dir="ltr">{formatDateTime(s.startAt)}</bdi>}</span>
                <StatusBadge status={s.status} />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}
