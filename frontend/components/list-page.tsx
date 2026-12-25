'use client';

import type { ReactNode } from 'react';
import { useApi } from '@/lib/use-api';
import { Card } from './ui/card';
import { EmptyState, ErrorState, LoadingState } from './states';

export type Column<T> = { label: string; render: (row: T) => ReactNode };

// صفحة قائمة موحدة: جدول في الشاشات الكبيرة وكروت في الموبايل،
// مع حالات loading / empty / error دايمًا.
export function ListPage<T extends { id: string }>({
  title,
  description,
  endpoint,
  columns,
  actions,
}: {
  title: string;
  description?: string;
  endpoint: string;
  columns: Column<T>[];
  actions?: ReactNode;
}) {
  const { data, error, loading, reload } = useApi<{ data: T[] }>(endpoint);
  const rows = data?.data ?? [];

  return (
    <section>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">{title}</h1>
          {description && <p className="text-muted">{description}</p>}
        </div>
        {actions && <div className="ms-auto">{actions}</div>}
      </div>
      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : rows.length === 0 ? (
        <EmptyState />
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded-2xl border border-border bg-surface md:block">
            <table className="w-full text-start text-sm">
              <thead>
                <tr className="border-b border-border text-muted">
                  {columns.map((c) => (
                    <th key={c.label} className="px-4 py-3 text-start font-semibold">
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-b border-border last:border-0">
                    {columns.map((c) => (
                      <td key={c.label} className="px-4 py-3">
                        {c.render(row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid gap-3 md:hidden">
            {rows.map((row) => (
              <Card key={row.id} className="grid gap-1.5 p-4">
                {columns.map((c) => (
                  <div key={c.label} className="flex items-center justify-between gap-3 text-sm">
                    <span className="font-semibold text-muted">{c.label}</span>
                    <span>{c.render(row)}</span>
                  </div>
                ))}
              </Card>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

export function KpiCard({ label, value }: { label: string; value: ReactNode }) {
  return (
    <Card>
      <p className="text-sm font-semibold text-muted">{label}</p>
      <p className="mt-1 text-3xl font-extrabold tabular-nums">{value}</p>
    </Card>
  );
}
