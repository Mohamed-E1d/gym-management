'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ListPage } from '@/components/list-page';
import { FormDialog, Notice, RowActions, SmallButton } from '@/components/crud';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { api, startCheckout } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';

export default function Page() {
  const router = useRouter();
  const memberships = useApi<{ data: any[] }>('/api/v1/member/membership');
  const [receipt, setReceipt] = useState<any | null>(null);
  const [notice, setNotice] = useState('');
  const [paying, setPaying] = useState(false);
  const pending = (memberships.data?.data ?? []).find((m) => m.status === 'PENDING_PAYMENT');

  async function payPending() {
    if (!pending) return;
    setPaying(true);
    try { router.push(await startCheckout({ membershipId: pending.id })); }
    catch (err) { setNotice(err instanceof Error ? err.message : 'Could not start the payment.'); setPaying(false); }
  }

  return (
    <div>
      <Notice>{notice}</Notice>
      {pending && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-warning/50 bg-warning/10 p-4">
          <p className="font-semibold">Your {pending.plan?.name ?? 'membership'} ({formatMoney(pending.priceSnapshot)}) is waiting for payment.</p>
          <Button className="ms-auto" disabled={paying} onClick={() => void payPending()}>{paying ? 'Opening payment…' : 'Pay online'}</Button>
        </div>
      )}
      <ListPage<any>
        title="Payments"
        description="Everything you've paid, with receipts."
        endpoint="/api/v1/member/payments"
        emptyText="No payments yet."
        columns={[
          { label: 'Receipt', render: (r: any) => r.receiptNumber ?? '—' },
          { label: 'Amount', render: (r: any) => formatMoney(r.amount) },
          { label: 'Method', render: (r: any) => String(r.method ?? '').replaceAll('_', ' ') },
          { label: 'Paid', render: (r: any) => formatDate(r.paidAt ?? r.createdAt) },
          { label: 'Status', render: (r: any) => <StatusBadge status={r.status ?? 'PAID'} /> },
          { label: 'Actions', render: (r: any) => (
            <RowActions><SmallButton onClick={() => setReceipt(r)}>Receipt</SmallButton></RowActions>
          ) },
        ]}
      />
      <FormDialog open={receipt !== null} title="Receipt" submitLabel="Print receipt" pendingLabel="Opening print…"
        onClose={() => setReceipt(null)}
        onSubmit={async () => { window.print(); }}>
        {receipt && (
          <dl className="grid gap-2 text-sm">
            <div className="flex justify-between"><dt className="text-muted">Receipt no.</dt><dd className="font-semibold">{receipt.receiptNumber ?? '—'}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Amount</dt><dd className="font-extrabold tabular-nums">{formatMoney(receipt.amount)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Method</dt><dd>{String(receipt.method ?? '').replaceAll('_', ' ')}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Paid</dt><dd>{formatDateTime(receipt.paidAt ?? receipt.createdAt)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Status</dt><dd><StatusBadge status={receipt.status ?? 'PAID'} /></dd></div>
            <p className="mt-2 text-muted">IRON HOUSE, El-Gomhoreya Street, Beni Suef. Keep this for your records — it is not a tax invoice.</p>
          </dl>
        )}
      </FormDialog>
    </div>
  );
}
