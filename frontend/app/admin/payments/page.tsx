'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useRef, useState } from 'react';
import { ListPage } from '@/components/list-page';
import {
  Field,
  FormDialog,
  Input,
  Notice,
  RowActions,
  Select,
  SmallButton,
  Textarea,
} from '@/components/crud';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/badge';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';
import { useLocale } from '@/lib/i18n';
import { enumText, isolate, type Translate, dataName, statementText } from '@/components/display';
import { Banner, dashError, useTxt } from '@/components/dashboard-shared';

const METHODS = [
  { value: 'CASH' },
  { value: 'CARD_POS' },
  { value: 'INSTAPAY' },
  { value: 'BANK_TRANSFER' },
];

function methodLabel(value: string, t: Translate) {
  return enumText(t, value);
}

function SummaryRow({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span className="text-muted">{label}</span>
      <span className={strong ? 'text-base font-extrabold tabular-nums' : 'font-semibold'}><bdi>{value}</bdi></span>
    </div>
  );
}

export default function PaymentsPage() {
  const { locale, t } = useLocale();
  const x = useTxt();
  const memberships = useApi<{ data: any[] }>('/api/v1/admin/memberships?pageSize=100');
  const enrollments = useApi<{ data: any[] }>('/api/v1/admin/pt-enrollments?pageSize=100');
  const openMemberships = (memberships.data?.data ?? []).filter((m) => m.status !== 'CANCELLED');
  const openEnrollments = (enrollments.data?.data ?? []).filter((e) => e.status !== 'CANCELLED');

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  // تسجيل دفعة: فورم وبعدين ملخص تأكيد قبل الحفظ
  const [formOpen, setFormOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [kind, setKind] = useState<'membership' | 'pt'>('membership');
  const [targetId, setTargetId] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('CASH');
  const idempotencyKey = useRef('');
  const savedRef = useRef(false);

  // استرجاع
  const [refunding, setRefunding] = useState<any | null>(null);
  const [refundFormOpen, setRefundFormOpen] = useState(false);
  const [refundConfirmOpen, setRefundConfirmOpen] = useState(false);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const refundSavedRef = useRef(false);

  // إيصال
  const [receipt, setReceipt] = useState<any | null>(null);
  const [receiptLoadingId, setReceiptLoadingId] = useState('');

  const target =
    kind === 'membership'
      ? openMemberships.find((m) => m.id === targetId)
      : openEnrollments.find((e) => e.id === targetId);
  const targetMember = target?.member?.name ?? '';
  const targetItem =
    kind === 'membership'
      ? target
        ? t('app.membership_d9e1bb', { v0: dataName(t, target.plan.name) })
        : ''
      : target
        ? t('app.with_fd6f1c', { v0: dataName(t, target.package.name), v1: target.trainer.user.name })
        : '';
  const targetTotal = target ? Number(kind === 'membership' ? target.priceSnapshot : target.totalPrice) : 0;

  const refundedSoFar = refunding
    ? (refunding.refunds ?? []).reduce((s: number, r: any) => s + Number(r.amount), 0)
    : 0;
  const refundable = refunding ? Number(refunding.amount) - refundedSoFar : 0;
  const refundMember = refunding?.membership?.member.name || refunding?.ptEnrollment?.member.name || '';

  function refresh(message: string) {
    setNotice(message);
    setError('');
    setRefreshKey((k) => k + 1);
    void memberships.reload();
    void enrollments.reload();
  }

  function openForm() {
    idempotencyKey.current = crypto.randomUUID();
    savedRef.current = false;
    setKind('membership');
    setTargetId('');
    setAmount('');
    setMethod('CASH');
    setFormOpen(true);
  }

  function chooseTarget(id: string) {
    setTargetId(id);
    const chosen =
      kind === 'membership'
        ? openMemberships.find((m) => m.id === id)
        : openEnrollments.find((e) => e.id === id);
    if (chosen) {
      setAmount(String(Number(kind === 'membership' ? chosen.priceSnapshot : chosen.totalPrice)));
    }
  }

  async function review() {
    if (!targetId) throw new Error(kind === 'membership' ? t('app.choose_a_membership_first_b2a938') : t('app.choose_a_pt_package_first_a69554'));
    if (!(Number(amount) > 0)) throw new Error(t('app.enter_an_amount_greater_than_f18055'));
    setConfirmOpen(true);
  }

  async function save() {
    const res = await api<{ data: any }>('/api/v1/admin/payments', {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey.current },
      body: JSON.stringify({
        ...(kind === 'membership' ? { membershipId: targetId } : { ptEnrollmentId: targetId }),
        amount: Number(amount),
        method,
      }),
    });
    savedRef.current = true;
    refresh(
      `${t('app.payment_recorded_by_a6ebd7', { v0: formatMoney(res.data.amount), v1: methodLabel(res.data.method, t) })} ` +
        t('app.from_receipt_e675a1', { v0: targetMember, v1: res.data.receiptNumber }),
    );
  }

  function closeConfirm() {
    setConfirmOpen(false);
    if (savedRef.current) {
      setTargetId('');
      setAmount('');
    } else {
      // رجوع للفورم للتعديل، بنفس مفتاح عدم التكرار
      setFormOpen(true);
    }
  }

  async function reviewRefund() {
    if (!(Number(refundAmount) > 0)) throw new Error(t('app.enter_an_amount_greater_than_f18055'));
    if (Number(refundAmount) > refundable) {
      throw new Error(t('app.only_is_left_to_refund_094603', { v0: formatMoney(refundable) }));
    }
    if (refundReason.trim().length < 2) throw new Error(t('app.write_a_short_reason_for_626be1'));
    setRefundConfirmOpen(true);
  }

  async function saveRefund() {
    const res = await api<{ data: any }>(`/api/v1/admin/payments/${refunding.id}/refunds`, {
      method: 'POST',
      body: JSON.stringify({ amount: Number(refundAmount), reason: refundReason.trim() }),
    });
    refundSavedRef.current = true;
    refresh(
      `${t('app.refunded_to_4e7537', { v0: formatMoney(res.data.amount), v1: refundMember })} ` +
        t('app.receipt_the_original_payment_stays_35d835', { v0: refunding.receiptNumber }),
    );
  }

  function closeRefundConfirm() {
    setRefundConfirmOpen(false);
    if (refundSavedRef.current) {
      setRefunding(null);
      setRefundAmount('');
      setRefundReason('');
    } else {
      setRefundFormOpen(true);
    }
  }

  async function showReceipt(row: any) {
    setError('');
    setReceiptLoadingId(row.id);
    try {
      const res = await api<{ data: any }>(`/api/v1/admin/payments/${row.id}/receipt`);
      setReceipt(res.data);
    } catch (err) {
      setError(dashError(err, locale));
    } finally {
      setReceiptLoadingId('');
    }
  }

  const receiptPayment = receipt?.payment;
  const receiptRefunds: any[] = receiptPayment?.refunds ?? [];
  const receiptRefunded = receiptRefunds.reduce((s, r) => s + Number(r.amount), 0);

  return (
    <div>
      <Notice>{notice}</Notice>
      {error && <Banner tone="danger">{error}</Banner>}
      <ListPage<any>
        key={refreshKey}
        title={t('app.payments_daef64')}
        endpoint="/api/v1/admin/payments?pageSize=50"
        actions={<Button onClick={openForm}>{t('app.record_payment_c5717b')}</Button>}
        columns={[
          { label: t('app.receipt_d6d7c5'), render: (r) => <bdi dir="ltr">{r.receiptNumber}</bdi> },
          { label: t('app.member_858ba4'), render: (r) => r.membership?.member.name || r.ptEnrollment?.member.name || '—' },
          {
            label: x('البيان', 'Description'),
            render: (r) => (r.statement?.label ? statementText(t, locale, r.statement.label) : null)
              ?? (r.membership ? x('عضوية', 'Membership') : r.ptEnrollment ? x('باقة PT', 'PT package') : '—'),
          },
          { label: t('app.amount_b2f406'), render: (r) => <bdi dir="ltr">{formatMoney(r.amount)}</bdi> },
          { label: t('app.method_4c3880'), render: (r) => methodLabel(r.method, t) },
          { label: t('app.paid_e0010a'), render: (r) => <bdi dir="ltr">{formatDate(r.paidAt)}</bdi> },
          { label: t('app.status_ec53a8'), render: (r) => <StatusBadge status={r.status} /> },
          {
            label: t('app.actions_06df33'),
            render: (r) => (
              <RowActions>
                <SmallButton disabled={receiptLoadingId === r.id} onClick={() => void showReceipt(r)}>
                  {receiptLoadingId === r.id ? t('app.loading_5f02f0') : t('app.receipt_d6d7c5')}
                </SmallButton>
                {['COMPLETED', 'PARTIALLY_REFUNDED'].includes(r.status) && Number(r.amount) - (r.refunds ?? []).reduce((sum: number, rf: any) => sum + Number(rf.amount), 0) > 0 && (
                  <SmallButton
                    variant="ghost"
                    onClick={() => {
                      refundSavedRef.current = false;
                      setRefunding(r);
                      setRefundFormOpen(true);
                      const left =
                        Number(r.amount) -
                        (r.refunds ?? []).reduce((s: number, x: any) => s + Number(x.amount), 0);
                      setRefundAmount(String(left));
                      setRefundReason('');
                    }}
                  >
                    {t('app.refund_76f0ed')}</SmallButton>
                )}
              </RowActions>
            ),
          },
        ]}
      />

      <FormDialog
        open={formOpen}
        title={t('app.record_payment_c5717b')}
        description={t('app.for_a_membership_or_a_c50e81')}
        submitLabel={t('app.review_payment_0c1aa6')}
        pendingLabel={t('app.checking_cbe701')}
        onClose={() => setFormOpen(false)}
        onSubmit={review}
      >
        <Field label={t('app.payment_for_ec0d95')}>
          <Select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value as 'membership' | 'pt');
              setTargetId('');
              setAmount('');
            }}
          >
            <option value="membership">{t('app.membership_77a3f5')}</option>
            <option value="pt">{t('app.pt_package_a8d884')}</option>
          </Select>
        </Field>
        <Field label={kind === 'membership' ? t('app.membership_77a3f5') : t('app.pt_package_a8d884')}>
          <Select required value={targetId} onChange={(e) => chooseTarget(e.target.value)}>
            <option value="">{kind === 'membership' ? t('app.choose_a_membership_b3878f') : t('app.choose_a_pt_package_ba3f2c')}</option>
            {kind === 'membership'
              ? openMemberships.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.member.name} — {dataName(t, m.plan.name)} — {isolate(formatMoney(m.priceSnapshot))} ({enumText(t, m.status)})
                  </option>
                ))
              : openEnrollments.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.member.name} — {dataName(t, e.package.name)} {' '}{t('app.with_23a58b')}{' '}{e.trainer.user.name} — {isolate(formatMoney(e.totalPrice))} ({enumText(t, e.status)})
                  </option>
                ))}
          </Select>
        </Field>
        <Field
          label={t('app.amount_egp_10a45b')}
          hint={target ? t('app.full_price_is_a_smaller_0da1a9', { v0: formatMoney(targetTotal) }) : undefined}
        >
          <Input
            type="number"
            min={0}
            step="0.01"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
          />
        </Field>
        <Field label={t('app.method_4c3880')}>
          <Select value={method} onChange={(e) => setMethod(e.target.value)}>
            {METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {enumText(t, m.value)}
              </option>
            ))}
          </Select>
        </Field>
      </FormDialog>

      <FormDialog
        open={confirmOpen}
        title={t('app.check_before_saving_2f61d1')}
        description={t('app.this_records_the_payment_right_eb4e29')}
        submitLabel={t('app.save_payment_7f0675')}
        pendingLabel={t('app.saving_eedf6b')}
        onClose={closeConfirm}
        onSubmit={save}
      >
        <div className="grid gap-2 rounded-lg bg-background p-4 text-sm">
          <SummaryRow label={t('app.member_858ba4')} value={targetMember} />
          <SummaryRow label={t('app.for_39e61d')} value={targetItem} />
          <SummaryRow label={t('app.method_4c3880')} value={methodLabel(method, t)} />
          <SummaryRow label={t('app.amount_b2f406')} value={formatMoney(Number(amount))} strong />
          {target && Number(amount) < targetTotal && (
            <p className="text-muted">
              {t('app.part_payment_8e101e')}{' '}<bdi dir="ltr">{formatMoney(targetTotal - Number(amount))}</bdi>{' '}{t('app.of_the_full_price_stays_ba3216')}</p>
          )}
        </div>
      </FormDialog>

      <FormDialog
        open={refundFormOpen}
        title={t('app.refund_payment_e88528')}
        description={
          refunding
            ? `${t('app.receipt_paid_222912', { v0: refundMember, v1: refunding.receiptNumber, v2: formatMoney(refunding.amount) })} ` +
              `${t('app.by_on_71d93b', { v0: methodLabel(refunding.method, t), v1: formatDate(refunding.paidAt) })} ` +
              t('app.is_still_refundable_d955ac', { v0: formatMoney(refundable) })
            : undefined
        }
        submitLabel={t('app.review_refund_e29500')}
        pendingLabel={t('app.checking_cbe701')}
        onClose={() => setRefundFormOpen(false)}
        onSubmit={reviewRefund}
      >
        <Field label={t('app.refund_amount_egp_fa561e')} hint={t('app.leave_the_full_amount_for_9ad7e0')}>
          <Input
            type="number"
            min={0}
            step="0.01"
            required
            value={refundAmount}
            onChange={(e) => setRefundAmount(e.target.value)}
          />
        </Field>
        <Field label={t('app.reason_fffcb4')}>
          <Textarea
            required
            value={refundReason}
            onChange={(e) => setRefundReason(e.target.value)}
            placeholder={t('app.e_g_member_cancelled_before_c8194a')}
          />
        </Field>
      </FormDialog>

      <FormDialog
        open={refundConfirmOpen}
        title={t('app.check_before_refunding_e28c5c')}
        description={t('app.the_refund_is_saved_as_0b30ed')}
        submitLabel={x('أيوه، أكّد الاسترجاع', 'Yes, confirm refund')}
        pendingLabel={t('app.saving_eedf6b')}
        destructive
        onClose={closeRefundConfirm}
        onSubmit={saveRefund}
      >
        <div className="grid gap-2 rounded-lg bg-background p-4 text-sm">
          <SummaryRow label={t('app.member_858ba4')} value={refundMember} />
          <SummaryRow label={t('app.receipt_d6d7c5')} value={refunding?.receiptNumber ?? ''} />
          {refunding && <SummaryRow label={x('الدفعة الأصلية', 'Original payment')} value={`${formatMoney(refunding.amount)} · ${methodLabel(refunding.method, t)} · ${formatDate(refunding.paidAt)}`} />}
          {refunding && refundedSoFar > 0 && <SummaryRow label={x('استرجع قبل كده', 'Already refunded')} value={formatMoney(refundedSoFar)} />}
          <SummaryRow label={t('app.reason_fffcb4')} value={refundReason.trim()} />
          <SummaryRow label={x('هيرجع للعضو', 'Back to the member')} value={formatMoney(Number(refundAmount))} strong />
          <p className="font-semibold text-danger-text">
            {x('ده تأكيد نهائي: الاسترجاع هيتسجل كسجل جديد ومش هيتلغي من هنا، والدفعة الأصلية هتفضل في السجلات.',
              'Final confirmation: the refund is saved as a new record and cannot be undone here; the original payment stays in the records.')}
          </p>
          {refunding && Number(refundAmount) < refundable && (
            <p className="text-muted">
              {t('app.partial_refund_e98d6f')}{' '}<bdi dir="ltr">{formatMoney(refundable - Number(refundAmount))}</bdi>{' '}{t('app.stays_refundable_on_this_payment_17b454')}</p>
          )}
        </div>
      </FormDialog>

      <FormDialog
        open={Boolean(receipt)}
        title={receipt?.gymName ?? t('app.receipt_d6d7c5')}
        description={receiptPayment ? t('app.receipt_f9bf51', { v0: receiptPayment.receiptNumber }) : undefined}
        submitLabel={t('app.done_f92965')}
        onClose={() => setReceipt(null)}
        onSubmit={async () => {}}
      >
        {receiptPayment && (
          <div className="grid gap-2 rounded-lg bg-background p-4 text-sm">
            <SummaryRow
              label={t('app.member_858ba4')}
              value={
                receiptPayment.membership?.member.name ||
                receiptPayment.ptEnrollment?.member.name ||
                '—'
              }
            />
            <SummaryRow
              label={t('app.for_39e61d')}
              value={
                receiptPayment.membership
                  ? t('app.membership_d9e1bb', { v0: dataName(t, receiptPayment.membership.plan.name) })
                  : receiptPayment.ptEnrollment
                    ? t('app.with_fd6f1c', { v0: dataName(t, receiptPayment.ptEnrollment.package.name), v1: receiptPayment.ptEnrollment.trainer.user.name })
                    : '—'
              }
            />
            {receiptPayment.membership && (
              <SummaryRow label={x('فترة العضوية', 'Membership period')} value={`${formatDate(receiptPayment.membership.startDate)} – ${formatDate(receiptPayment.membership.endDate)}`} />
            )}
            {receiptPayment.ptEnrollment && (
              <SummaryRow label={x('باقة PT', 'PT package')} value={`${receiptPayment.ptEnrollment.purchasedSessions} ${x('حصة', 'sessions')} · ${x('صالحة لحد', 'valid until')} ${formatDate(receiptPayment.ptEnrollment.endsAt)}`} />
            )}
            <SummaryRow label={t('app.method_4c3880')} value={methodLabel(receiptPayment.method, t)} />
            <SummaryRow label={t('app.paid_e0010a')} value={formatDateTime(receiptPayment.paidAt)} />
            <SummaryRow label={t('app.status_ec53a8')} value={enumText(t, receiptPayment.status)} />
            <SummaryRow label={t('app.amount_b2f406')} value={formatMoney(receiptPayment.amount)} strong />
            {receiptRefunds.map((r) => (
              <SummaryRow
                key={r.id}
                label={t('app.refund_6628ed', { v0: formatDate(r.createdAt), v1: r.reason })}
                value={`− ${formatMoney(r.amount)}`}
              />
            ))}
            {receiptRefunded > 0 && (
              <SummaryRow label={t('app.net_5012af')} value={formatMoney(Number(receiptPayment.amount) - receiptRefunded)} strong />
            )}
          </div>
        )}
      </FormDialog>
    </div>
  );
}
