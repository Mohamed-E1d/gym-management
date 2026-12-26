'use client';

import type { ReactNode } from 'react';
import { useApi } from '@/lib/use-api';
import { useLocale } from '@/lib/i18n';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { EmptyState, ErrorState, LoadingState } from './states';

export type Column<T> = { label: string; render: (row: T) => ReactNode };

export function ListPage<T extends { id: string }>({
  title, description, endpoint, columns, actions, emptyText, page, pageSize = 20, onPageChange,
}: {
  title: string; description?: string; endpoint: string; columns: Column<T>[];
  actions?: ReactNode; emptyText?: string;
  page?: number; pageSize?: number; onPageChange?: (page: number) => void;
}) {
  const { t } = useLocale();
  const { data, error, loading, reload } = useApi<{ data: T[]; total?: number; page?: number }>(endpoint);
  const rows = data?.data ?? [];
  const total = data?.total;
  const pages = total !== undefined ? Math.max(1, Math.ceil(total / pageSize)) : undefined;
  const current = page ?? data?.page ?? 1;

  return (
    <section>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">{title}</h1>
          {description && <p className="text-muted">{description}</p>}
        </div>
        {actions && <div className="ms-auto flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {loading ? <LoadingState />
        : error ? <ErrorState message={error} onRetry={reload} />
        : rows.length === 0 ? <EmptyState text={emptyText} />
        : (
          <>
            <div className="hidden overflow-x-auto rounded-2xl border border-border bg-surface md:block">
              <table className="w-full text-start text-sm">
                <thead><tr className="border-b border-border text-muted">
                  {columns.map((c) => <th key={c.label} scope="col" className="px-4 py-3 text-start font-semibold">{c.label}</th>)}
                </tr></thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id} className="border-b border-border last:border-0">
                      {columns.map((c) => <td key={c.label} className="px-4 py-3">{c.render(row)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid gap-3 md:hidden">
              {rows.map((row) => (
                <Card key={row.id} className="grid gap-1.5 p-4">
                  {columns.map((c) => (
                    <div key={c.label} className="flex flex-wrap items-center justify-between gap-3 text-sm">
                      <span className="font-semibold text-muted">{c.label}</span><span>{c.render(row)}</span>
                    </div>
                  ))}
                </Card>
              ))}
            </div>
          </>
        )}
      {onPageChange && pages !== undefined && pages > 1 && (
        <nav className="mt-4 flex items-center justify-center gap-3" aria-label={t('app.pagination_cbb815')}>
          <Button variant="outline" disabled={current <= 1 || loading} onClick={() => onPageChange(current - 1)}>{t('common.previous')}</Button>
          <span className="text-sm font-semibold tabular-nums">{t('common.page', { page: current, pages })}</span>
          <Button variant="outline" disabled={current >= pages || loading} onClick={() => onPageChange(current + 1)}>{t('common.next')}</Button>
        </nav>
      )}
    </section>
  );
}

export function KpiCard({ label, value }: { label: string; value: ReactNode }) {
  return (
    <Card className="dash-kpi">
      <p className="text-sm font-semibold text-muted">{label}</p>
      <p className="mt-1 text-3xl font-extrabold tabular-nums"><bdi>{value}</bdi></p>
    </Card>
  );
}
