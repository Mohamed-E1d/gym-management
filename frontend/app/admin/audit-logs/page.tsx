'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { ListPage } from '@/components/list-page';
import { StatusBadge } from '@/components/ui/badge';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';

export default function Page() {
  return (
    <ListPage<any>
      title="Audit logs"
      endpoint="/api/v1/admin/audit-logs?pageSize=50"
      columns={[
        { label: 'When', render: (r: any) => formatDateTime(r.createdAt) },
        { label: 'Actor', render: (r: any) => r.actor?.name || "system" },
        { label: 'Action', render: (r: any) => r.action },
        { label: 'Entity', render: (r: any) => r.entity },
      ]}
    />
  );
}
