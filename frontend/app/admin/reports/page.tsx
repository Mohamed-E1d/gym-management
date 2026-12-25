'use client';

import { useState } from 'react';
import { Field, Input } from '@/components/crud';
import { KpiCard } from '@/components/list-page';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { useApi } from '@/lib/use-api';
import { formatDate, formatMoney } from '@/lib/format';
import { useLocale } from '@/lib/i18n';

type Revenue = { gross: string; refunds: string; net: string; outstanding: string; payments: number };

export default function ReportsPage() {
  const { t } = useLocale();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [period, setPeriod] = useState<{ from: string; to: string } | null>(null);
  const [periodError, setPeriodError] = useState('');

  const query = period
    ? `?${new URLSearchParams({
        ...(period.from ? { from: new Date(`${period.from}T00:00:00`).toISOString() } : {}),
        ...(period.to ? { to: new Date(`${period.to}T23:59:59`).toISOString() } : {}),
      }).toString()}`
    : '';
  const { data, error, loading, reload } = useApi<{ data: Revenue }>(
    `/api/v1/admin/reports/revenue${query}`,
  );

  function applyPeriod() {
    setPeriodError('');
    if (!from && !to) {
      setPeriodError(t('app.pick_at_least_a_start_d42df5'));
      return;
    }
    if (from && to && from > to) {
      setPeriodError(t('app.the_start_date_is_after_de8504'));
      return;
    }
    setPeriod({ from, to });
  }

  function clearPeriod() {
    setFrom('');
    setTo('');
    setPeriodError('');
    setPeriod(null);
  }

  const periodLabel = period
    ? t('app.showing_f52b01', { v0: period.from ? t('app.from_de69e5', { v0: formatDate(period.from) }) : t('app.from_the_beginning_2b3818'), v1: period.to ? ` ${t('app.to_c6b253', { v0: formatDate(period.to) })}` : ` ${t('app.up_to_today_896587')}` })
    : t('app.showing_everything_so_far_pick_86b08b');

  return (
    <section>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">{t('app.reports_c91c7b')}</h1>
          <p className="text-muted">{periodLabel}</p>
        </div>
        <a href="/api/v1/admin/reports/export.csv" className="ms-auto">
          <Button variant="outline">{t('app.export_payments_csv_870506')}</Button>
        </a>
      </div>

      <div className="mb-5 flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-surface p-4">
        <div className="min-w-40 flex-1">
          <Field label={t('app.from_5da618')}>
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
        </div>
        <div className="min-w-40 flex-1">
          <Field label={t('app.to_e12167')}>
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
        </div>
        <Button onClick={applyPeriod}>{t('app.apply_9639e3')}</Button>
        {period && (
          <Button variant="outline" onClick={clearPeriod}>
            {t('app.clear_dc30bc')}</Button>
        )}
      </div>
      {periodError && (
        <p role="alert" className="mb-4 rounded-lg bg-danger/10 px-3 py-2 text-sm font-semibold text-danger-text">
          {periodError}
        </p>
      )}

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : !data ? (
        <EmptyState />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard label={t('app.gross_revenue_b0ea4a')} value={<bdi dir="ltr">{formatMoney(data.data.gross)}</bdi>} />
            <KpiCard label={t('app.refunds_53beb2')} value={<bdi dir="ltr">{formatMoney(data.data.refunds)}</bdi>} />
            <KpiCard label={t('app.net_revenue_fcff0c')} value={<bdi dir="ltr">{formatMoney(data.data.net)}</bdi>} />
            <KpiCard label={t('app.outstanding_a860ed')} value={<bdi dir="ltr">{formatMoney(data.data.outstanding)}</bdi>} />
          </div>
          <p className="mt-4 text-sm text-muted">
            {t('app.based_on_3e61af')}{' '}{data.data.payments} {data.data.payments === 1 ? t('app.payment_f83c2a') : t('app.payments_84d5ea')} {' '}{t('app.in_this_period_outstanding_is_cf53a2')}</p>
        </>
      )}
    </section>
  );
}
