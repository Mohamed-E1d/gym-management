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
import { useLocale } from '@/lib/i18n';
import { enumText, dataName } from '@/components/display';

export default function Page() {
  const { t } = useLocale();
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
    catch (err) { setNotice(err instanceof Error ? err.message : t('app.could_not_start_the_payment_3ade5b')); setPaying(false); }
  }

  return (
    <div>
      <Notice>{notice}</Notice>
      {pending && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-warning/50 bg-warning/10 p-4">
          <p className="font-semibold">{t('app.your_4ff70f')}{' '}{dataName(t, pending.plan?.name) || t('app.membershipLower')} ({<bdi dir="ltr">{formatMoney(pending.priceSnapshot)}</bdi>}{t('app.is_waiting_for_payment_6f4baf')}</p>
          <Button className="ms-auto" disabled={paying} onClick={() => void payPending()}>{paying ? t('app.opening_payment_6e8ed8') : t('app.pay_online_675039')}</Button>
        </div>
      )}
      <ListPage<any>
        title={t('app.payments_daef64')}
        description={t('app.everything_you_ve_paid_with_522b07')}
        endpoint="/api/v1/member/payments"
        emptyText={t('app.no_payments_yet_7e4e24')}
        columns={[
          { label: t('app.receipt_d6d7c5'), render: (r: any) => <bdi dir="ltr">{r.receiptNumber ?? '—'}</bdi> },
          { label: t('app.amount_b2f406'), render: (r: any) => <bdi dir="ltr">{formatMoney(r.amount)}</bdi> },
          { label: t('app.method_4c3880'), render: (r: any) => enumText(t, r.method) },
          { label: t('app.paid_e0010a'), render: (r: any) => <bdi dir="ltr">{formatDate(r.paidAt ?? r.createdAt)}</bdi> },
          { label: t('app.status_ec53a8'), render: (r: any) => <StatusBadge status={r.status ?? 'PAID'} /> },
          { label: t('app.actions_06df33'), render: (r: any) => (
            <RowActions><SmallButton onClick={() => setReceipt(r)}>{t('app.receipt_d6d7c5')}</SmallButton></RowActions>
          ) },
        ]}
      />
      <FormDialog open={receipt !== null} title={t('app.receipt_d6d7c5')} submitLabel={t('app.print_receipt_83e0ef')} pendingLabel={t('app.opening_print_9c18c5')}
        onClose={() => setReceipt(null)}
        onSubmit={async () => { window.print(); }}>
        {receipt && (
          <dl className="grid gap-2 text-sm">
            <div className="flex justify-between"><dt className="text-muted">{t('app.receipt_no_443eb2')}</dt><dd className="font-semibold"><bdi dir="ltr">{receipt.receiptNumber ?? '—'}</bdi></dd></div>
            <div className="flex justify-between"><dt className="text-muted">{t('app.amount_b2f406')}</dt><dd className="font-extrabold tabular-nums"><bdi dir="ltr">{formatMoney(receipt.amount)}</bdi></dd></div>
            <div className="flex justify-between"><dt className="text-muted">{t('app.method_4c3880')}</dt><dd>{enumText(t, receipt.method)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">{t('app.paid_e0010a')}</dt><dd><bdi dir="ltr">{formatDateTime(receipt.paidAt ?? receipt.createdAt)}</bdi></dd></div>
            <div className="flex justify-between"><dt className="text-muted">{t('app.status_ec53a8')}</dt><dd><StatusBadge status={receipt.status ?? 'PAID'} /></dd></div>
            <p className="mt-2 text-muted">{t('app.iron_house_el_gomhoreya_street_1a6b27')}</p>
          </dl>
        )}
      </FormDialog>
    </div>
  );
}
