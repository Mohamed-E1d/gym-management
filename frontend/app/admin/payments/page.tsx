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

const METHODS = [
  { value: 'CASH', label: 'Cash' },
  { value: 'CARD_POS', label: 'Card (POS)' },
  { value: 'INSTAPAY', label: 'InstaPay' },
  { value: 'BANK_TRANSFER', label: 'Bank transfer' },
];

function methodLabel(value: string) {
  return METHODS.find((m) => m.value === value)?.label ?? value.replaceAll('_', ' ');
}

function SummaryRow({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span className="text-muted">{label}</span>
      <span className={strong ? 'text-base font-extrabold tabular-nums' : 'font-semibold'}>{value}</span>
    </div>
  );
}

export default function PaymentsPage() {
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
        ? `${target.plan.name} membership`
        : ''
      : target
        ? `${target.package.name} with ${target.trainer.user.name}`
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
    if (!targetId) throw new Error(kind === 'membership' ? 'Choose a membership first.' : 'Choose a PT package first.');
    if (!(Number(amount) > 0)) throw new Error('Enter an amount greater than zero.');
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
      `Payment recorded: ${formatMoney(res.data.amount)} by ${methodLabel(res.data.method)} ` +
        `from ${targetMember} — receipt ${res.data.receiptNumber}.`,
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
    if (!(Number(refundAmount) > 0)) throw new Error('Enter an amount greater than zero.');
    if (Number(refundAmount) > refundable) {
      throw new Error(`Only ${formatMoney(refundable)} is left to refund on this payment.`);
    }
    if (refundReason.trim().length < 2) throw new Error('Write a short reason for the refund.');
    setRefundConfirmOpen(true);
  }

  async function saveRefund() {
    const res = await api<{ data: any }>(`/api/v1/admin/payments/${refunding.id}/refunds`, {
      method: 'POST',
      body: JSON.stringify({ amount: Number(refundAmount), reason: refundReason.trim() }),
    });
    refundSavedRef.current = true;
    refresh(
      `Refunded ${formatMoney(res.data.amount)} to ${refundMember} ` +
        `(receipt ${refunding.receiptNumber}). The original payment stays in the history.`,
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
      setError(err instanceof Error ? err.message : 'Could not load the receipt.');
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
      {error && (
        <p role="alert" className="mb-4 rounded-lg bg-danger/10 px-3 py-2 text-sm font-semibold text-danger-text">
          {error}
        </p>
      )}
      <ListPage<any>
        key={refreshKey}
        title="Payments"
        endpoint="/api/v1/admin/payments?pageSize=50"
        actions={<Button onClick={openForm}>Record payment</Button>}
        columns={[
          { label: 'Receipt', render: (r) => r.receiptNumber },
          { label: 'Member', render: (r) => r.membership?.member.name || r.ptEnrollment?.member.name || '—' },
          { label: 'Amount', render: (r) => formatMoney(r.amount) },
          { label: 'Method', render: (r) => methodLabel(r.method) },
          { label: 'Paid', render: (r) => formatDate(r.paidAt) },
          { label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
          {
            label: 'Actions',
            render: (r) => (
              <RowActions>
                <SmallButton disabled={receiptLoadingId === r.id} onClick={() => void showReceipt(r)}>
                  {receiptLoadingId === r.id ? 'Loading…' : 'Receipt'}
                </SmallButton>
                {r.status !== 'REFUNDED' && (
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
                    Refund
                  </SmallButton>
                )}
              </RowActions>
            ),
          },
        ]}
      />

      <FormDialog
        open={formOpen}
        title="Record payment"
        description="For a membership or a PT package. You will check a summary before anything is saved."
        submitLabel="Review payment"
        pendingLabel="Checking…"
        onClose={() => setFormOpen(false)}
        onSubmit={review}
      >
        <Field label="Payment for">
          <Select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value as 'membership' | 'pt');
              setTargetId('');
              setAmount('');
            }}
          >
            <option value="membership">Membership</option>
            <option value="pt">PT package</option>
          </Select>
        </Field>
        <Field label={kind === 'membership' ? 'Membership' : 'PT package'}>
          <Select required value={targetId} onChange={(e) => chooseTarget(e.target.value)}>
            <option value="">{kind === 'membership' ? 'Choose a membership…' : 'Choose a PT package…'}</option>
            {kind === 'membership'
              ? openMemberships.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.member.name} — {m.plan.name} — {formatMoney(m.priceSnapshot)} ({m.status.replaceAll('_', ' ').toLowerCase()})
                  </option>
                ))
              : openEnrollments.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.member.name} — {e.package.name} with {e.trainer.user.name} — {formatMoney(e.totalPrice)} ({e.status.replaceAll('_', ' ').toLowerCase()})
                  </option>
                ))}
          </Select>
        </Field>
        <Field
          label="Amount (EGP)"
          hint={target ? `Full price is ${formatMoney(targetTotal)}. A smaller amount is recorded as a part payment.` : undefined}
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
        <Field label="Method">
          <Select value={method} onChange={(e) => setMethod(e.target.value)}>
            {METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </Select>
        </Field>
      </FormDialog>

      <FormDialog
        open={confirmOpen}
        title="Check before saving"
        description="This records the payment right away. Go back if anything looks off."
        submitLabel="Save payment"
        pendingLabel="Saving…"
        onClose={closeConfirm}
        onSubmit={save}
      >
        <div className="grid gap-2 rounded-lg bg-background p-4 text-sm">
          <SummaryRow label="Member" value={targetMember} />
          <SummaryRow label="For" value={targetItem} />
          <SummaryRow label="Method" value={methodLabel(method)} />
          <SummaryRow label="Amount" value={formatMoney(Number(amount))} strong />
          {target && Number(amount) < targetTotal && (
            <p className="text-muted">
              Part payment — {formatMoney(targetTotal - Number(amount))} of the full price stays outstanding.
            </p>
          )}
        </div>
      </FormDialog>

      <FormDialog
        open={refundFormOpen}
        title="Refund payment"
        description={
          refunding
            ? `${refundMember} — receipt ${refunding.receiptNumber}, paid ${formatMoney(refunding.amount)} ` +
              `by ${methodLabel(refunding.method)} on ${formatDate(refunding.paidAt)}. ` +
              `${formatMoney(refundable)} is still refundable.`
            : undefined
        }
        submitLabel="Review refund"
        pendingLabel="Checking…"
        onClose={() => setRefundFormOpen(false)}
        onSubmit={reviewRefund}
      >
        <Field label="Refund amount (EGP)" hint="Leave the full amount for a full refund, or enter less for a partial one.">
          <Input
            type="number"
            min={0}
            step="0.01"
            required
            value={refundAmount}
            onChange={(e) => setRefundAmount(e.target.value)}
          />
        </Field>
        <Field label="Reason">
          <Textarea
            required
            value={refundReason}
            onChange={(e) => setRefundReason(e.target.value)}
            placeholder="e.g. Member cancelled before starting, paid twice by mistake…"
          />
        </Field>
      </FormDialog>

      <FormDialog
        open={refundConfirmOpen}
        title="Check before refunding"
        description="The refund is saved as its own record — the original payment is not edited or deleted."
        submitLabel="Save refund"
        pendingLabel="Saving…"
        destructive
        onClose={closeRefundConfirm}
        onSubmit={saveRefund}
      >
        <div className="grid gap-2 rounded-lg bg-background p-4 text-sm">
          <SummaryRow label="Member" value={refundMember} />
          <SummaryRow label="Receipt" value={refunding?.receiptNumber ?? ''} />
          <SummaryRow label="Reason" value={refundReason.trim()} />
          <SummaryRow label="Refund" value={formatMoney(Number(refundAmount))} strong />
          {refunding && Number(refundAmount) < refundable && (
            <p className="text-muted">
              Partial refund — {formatMoney(refundable - Number(refundAmount))} stays refundable on this payment.
            </p>
          )}
        </div>
      </FormDialog>

      <FormDialog
        open={Boolean(receipt)}
        title={receipt?.gymName ?? 'Receipt'}
        description={receiptPayment ? `Receipt ${receiptPayment.receiptNumber}` : undefined}
        submitLabel="Done"
        onClose={() => setReceipt(null)}
        onSubmit={async () => {}}
      >
        {receiptPayment && (
          <div className="grid gap-2 rounded-lg bg-background p-4 text-sm">
            <SummaryRow
              label="Member"
              value={
                receiptPayment.membership?.member.name ||
                receiptPayment.ptEnrollment?.member.name ||
                '—'
              }
            />
            <SummaryRow
              label="For"
              value={
                receiptPayment.membership
                  ? `${receiptPayment.membership.plan.name} membership`
                  : receiptPayment.ptEnrollment
                    ? `${receiptPayment.ptEnrollment.package.name} with ${receiptPayment.ptEnrollment.trainer.user.name}`
                    : '—'
              }
            />
            <SummaryRow label="Method" value={methodLabel(receiptPayment.method)} />
            <SummaryRow label="Paid" value={formatDateTime(receiptPayment.paidAt)} />
            <SummaryRow label="Amount" value={formatMoney(receiptPayment.amount)} strong />
            {receiptRefunds.map((r) => (
              <SummaryRow
                key={r.id}
                label={`Refund ${formatDate(r.createdAt)} — ${r.reason}`}
                value={`− ${formatMoney(r.amount)}`}
              />
            ))}
            {receiptRefunded > 0 && (
              <SummaryRow label="Net" value={formatMoney(Number(receiptPayment.amount) - receiptRefunded)} strong />
            )}
          </div>
        )}
      </FormDialog>
    </div>
  );
}
