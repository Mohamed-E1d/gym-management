'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { ListPage } from '@/components/list-page';
import { StatusBadge } from '@/components/ui/badge';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';

export default function Page() {
  return (
    <ListPage<any>
      title="My sessions"
      endpoint="/api/v1/member/pt/sessions"
      columns={[
        { label: 'Coach', render: (r: any) => r.trainer.user.name },
        { label: 'Start', render: (r: any) => formatDateTime(r.startAt) },
        { label: 'Status', render: (r: any) => <StatusBadge status={r.status} /> },
      ]}
    />
  );
}
