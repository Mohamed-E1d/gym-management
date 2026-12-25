'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { ListPage } from '@/components/list-page';
import { StatusBadge } from '@/components/ui/badge';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';

export default function Page() {
  return (
    <ListPage<any>
      title="Payments"
      endpoint="/api/v1/member/payments"
      columns={[
        { label: 'Receipt', render: (r: any) => r.receiptNumber },
        { label: 'Amount', render: (r: any) => formatMoney(r.amount) },
        { label: 'Method', render: (r: any) => r.method.replaceAll("_"," ") },
        { label: 'Paid', render: (r: any) => formatDate(r.paidAt) },
        { label: 'Status', render: (r: any) => <StatusBadge status={r.status} /> },
      ]}
    />
  );
}
