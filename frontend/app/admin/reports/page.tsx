'use client';

import { useState } from 'react';
import { Field, Input } from '@/components/crud';
import { KpiCard } from '@/components/list-page';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { useApi } from '@/lib/use-api';
import { formatDate, formatMoney } from '@/lib/format';

type Revenue = { gross: string; refunds: string; net: string; outstanding: string; payments: number };

export default function ReportsPage() {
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
      setPeriodError('Pick at least a start or an end date, or clear the filter to see everything.');
      return;
    }
    if (from && to && from > to) {
      setPeriodError('The start date is after the end date. Swap them and try again.');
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
    ? `Showing ${period.from ? `from ${formatDate(period.from)}` : 'from the beginning'}${
        period.to ? ` to ${formatDate(period.to)}` : ' up to today'
      }.`
    : 'Showing everything so far. Pick a period to narrow it down.';

  return (
    <section>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Reports</h1>
          <p className="text-muted">{periodLabel}</p>
        </div>
        <a href="/api/v1/admin/reports/export.csv" className="ms-auto">
          <Button variant="outline">Export payments CSV</Button>
        </a>
      </div>

      <div className="mb-5 flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-surface p-4">
        <div className="min-w-40 flex-1">
          <Field label="From">
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
        </div>
        <div className="min-w-40 flex-1">
          <Field label="To">
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
        </div>
        <Button onClick={applyPeriod}>Apply</Button>
        {period && (
          <Button variant="outline" onClick={clearPeriod}>
            Clear
          </Button>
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
            <KpiCard label="Gross revenue" value={formatMoney(data.data.gross)} />
            <KpiCard label="Refunds" value={formatMoney(data.data.refunds)} />
            <KpiCard label="Net revenue" value={formatMoney(data.data.net)} />
            <KpiCard label="Outstanding" value={formatMoney(data.data.outstanding)} />
          </div>
          <p className="mt-4 text-sm text-muted">
            Based on {data.data.payments} {data.data.payments === 1 ? 'payment' : 'payments'} in
            this period. Outstanding is what members still owe on pending memberships, so it
            doesn’t change with the dates.
          </p>
        </>
      )}
    </section>
  );
}
