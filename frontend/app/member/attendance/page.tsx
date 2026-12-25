'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { ListPage } from '@/components/list-page';
import { MemberQrCard } from '@/components/member-qr';
import { formatDateTime } from '@/lib/format';

export default function Page() {
  return (
    <div className="grid gap-2">
      <MemberQrCard />
      <ListPage<any>
        title="Attendance"
        description="Your check-ins at the front desk."
        endpoint="/api/v1/member/attendance"
        emptyText="No visits yet — your first check-in will show up here."
        columns={[
          { label: 'Check in', render: (r: any) => formatDateTime(r.checkInAt) },
          { label: 'Check out', render: (r: any) => (r.checkOutAt ? formatDateTime(r.checkOutAt) : 'Still in the gym') },
        ]}
      />
    </div>
  );
}
