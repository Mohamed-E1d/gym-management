'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { ListPage } from '@/components/list-page';
import { StatusBadge } from '@/components/ui/badge';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';

export default function Page() {
  return (
    <ListPage<any>
      title="Attendance"
      endpoint="/api/v1/member/attendance"
      columns={[
        { label: 'Check in', render: (r: any) => formatDateTime(r.checkInAt) },
        { label: 'Check out', render: (r: any) => formatDateTime(r.checkOutAt) },
      ]}
    />
  );
}
