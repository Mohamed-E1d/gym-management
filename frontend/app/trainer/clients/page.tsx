'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { ListPage } from '@/components/list-page';
import { StatusBadge } from '@/components/ui/badge';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';

export default function Page() {
  return (
    <ListPage<any>
      title="My clients"
      endpoint="/api/v1/trainer/clients"
      columns={[
        { label: 'Member', render: (r: any) => r.member.name },
        { label: 'Package', render: (r: any) => r.package.name },
        { label: 'Remaining', render: (r: any) => r.remainingSessions },
        { label: 'Ends', render: (r: any) => formatDate(r.endsAt) },
        { label: 'Status', render: (r: any) => <StatusBadge status={r.status} /> },
      ]}
    />
  );
}
