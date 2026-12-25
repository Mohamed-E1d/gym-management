'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { ListPage } from '@/components/list-page';
import { formatDateTime } from '@/lib/format';

function detailsText(r: any): string {
  const d = r.details ?? r.metadata ?? r.changes ?? r.payload;
  if (!d) return '—';
  if (typeof d === 'string') return d;
  const entries = Object.entries(d).filter(([, v]) => v !== null && v !== undefined && typeof v !== 'object');
  return entries.length ? entries.map(([k, v]) => `${k}: ${v}`).join(' · ') : JSON.stringify(d);
}

export default function Page() {
  return (
    <ListPage<any>
      title="Audit logs"
      description="Who did what, and when — payments, refunds, suspensions and other sensitive actions."
      endpoint="/api/v1/admin/audit-logs?pageSize=50"
      emptyText="No sensitive actions recorded yet."
      columns={[
        { label: 'When', render: (r: any) => formatDateTime(r.createdAt) },
        { label: 'Actor', render: (r: any) => r.actor?.name ?? r.actorName ?? r.user?.name ?? 'System' },
        { label: 'Action', render: (r: any) => <span className="font-semibold">{String(r.action ?? '').replaceAll('_', ' ')}</span> },
        { label: 'Entity', render: (r: any) => `${r.entity ?? r.entityType ?? '—'}${r.entityId ? ` · ${String(r.entityId).slice(0, 8)}` : ''}` },
        { label: 'Details', render: (r: any) => <span className="text-muted">{detailsText(r)}</span> },
      ]}
    />
  );
}
