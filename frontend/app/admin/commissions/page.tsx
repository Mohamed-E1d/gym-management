'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import { ListPage } from '@/components/list-page';
import { Select } from '@/components/crud';
import { StatusBadge } from '@/components/ui/badge';
import { formatDate, formatMoney } from '@/lib/format';

export default function CommissionsPage() {
  const [status, setStatus] = useState('');
  const endpoint = `/api/v1/admin/commissions?pageSize=50${status ? `&status=${status}` : ''}`;

  return (
    <ListPage<any>
      key={endpoint}
      title="Commissions"
      description="What each coach earned from completed PT sessions. Pending ones are paid out from the Payouts screen."
      endpoint={endpoint}
      actions={
        <div className="w-44">
          <label htmlFor="commission-status" className="sr-only">
            Filter by status
          </label>
          <Select id="commission-status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            <option value="PENDING">Pending</option>
            <option value="PAID">Paid</option>
          </Select>
        </div>
      }
      columns={[
        { label: 'Coach', render: (r) => r.trainer.user.name },
        { label: 'Member', render: (r) => r.session.member.name },
        { label: 'Date', render: (r) => formatDate(r.createdAt) },
        { label: 'Amount', render: (r) => formatMoney(r.amount) },
        { label: 'Rate', render: (r) => `${Number(r.rateSnapshot)}%` },
        { label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
      ]}
    />
  );
}
