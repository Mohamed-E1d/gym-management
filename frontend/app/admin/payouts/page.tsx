'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useRef, useState } from 'react';
import { ListPage } from '@/components/list-page';
import { Checkbox, Field, FormDialog, Notice, Select } from '@/components/crud';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { formatDate, formatMoney } from '@/lib/format';

const METHODS = [
  { value: 'CASH', label: 'Cash' },
  { value: 'CARD_POS', label: 'Card (POS)' },
  { value: 'INSTAPAY', label: 'InstaPay' },
  { value: 'BANK_TRANSFER', label: 'Bank transfer' },
];

function methodLabel(value: string) {
  return METHODS.find((m) => m.value === value)?.label ?? value.replaceAll('_', ' ');
}

export default function PayoutsPage() {
  const trainers = useApi<{ data: any[] }>('/api/v1/admin/trainers');

  const [notice, setNotice] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [trainerId, setTrainerId] = useState('');
  const [method, setMethod] = useState('CASH');
  const [pending, setPending] = useState<any[]>([]);
  const [loadingPending, setLoadingPending] = useState(false);
  const [pendingError, setPendingError] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const savedRef = useRef(false);

  const trainer = (trainers.data?.data ?? []).find((t) => t.userId === trainerId);
  const selected = pending.filter((c) => selectedIds.includes(c.id));
  const total = selected.reduce((s, c) => s + Number(c.amount), 0);

  // العمولات الـpending للمدرب المختار بس
  useEffect(() => {
    if (!formOpen || !trainerId) {
      setPending([]);
      setSelectedIds([]);
      return;
    }
    let cancelled = false;
    setLoadingPending(true);
    setPendingError('');
    api<{ data: any[] }>(
      `/api/v1/admin/commissions?status=PENDING&trainerId=${trainerId}&pageSize=100`,
    )
      .then((res) => {
        if (cancelled) return;
        setPending(res.data);
        setSelectedIds(res.data.map((c) => c.id));
      })
      .catch((err) => {
        if (!cancelled) {
          setPending([]);
          setSelectedIds([]);
          setPendingError(err instanceof Error ? err.message : 'Could not load pending commissions.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPending(false);
      });
    return () => {
      cancelled = true;
    };
  }, [formOpen, trainerId]);

  function openForm() {
    savedRef.current = false;
    setTrainerId('');
    setMethod('CASH');
    setFormOpen(true);
  }

  function toggle(id: string, checked: boolean) {
    setSelectedIds((ids) => (checked ? [...ids, id] : ids.filter((x) => x !== id)));
  }

  async function review() {
    if (!trainerId) throw new Error('Choose a coach first.');
    if (selectedIds.length === 0) throw new Error('Pick at least one pending commission to pay out.');
    setConfirmOpen(true);
  }

  async function save() {
    const res = await api<{ data: any }>('/api/v1/admin/payouts', {
      method: 'POST',
      body: JSON.stringify({ trainerId, commissionIds: selectedIds, method }),
    });
    savedRef.current = true;
    setNotice(
      `Paid ${formatMoney(res.data.totalAmount)} to ${trainer?.user.name ?? 'the coach'} ` +
        `by ${methodLabel(method)} — ${selectedIds.length} commission${selectedIds.length === 1 ? '' : 's'} settled.`,
    );
    setRefreshKey((k) => k + 1);
  }

  function closeConfirm() {
    setConfirmOpen(false);
    if (savedRef.current) {
      setTrainerId('');
      setSelectedIds([]);
      setPending([]);
    } else {
      setFormOpen(true);
    }
  }

  return (
    <div>
      <Notice>{notice}</Notice>
      <ListPage<any>
        key={refreshKey}
        title="Payouts"
        endpoint="/api/v1/admin/payouts"
        actions={<Button onClick={openForm}>Pay out commissions</Button>}
        columns={[
          { label: 'Coach', render: (r) => r.trainer.user.name },
          { label: 'Total', render: (r) => formatMoney(r.totalAmount) },
          { label: 'Method', render: (r) => methodLabel(r.method) },
          { label: 'Paid', render: (r) => formatDate(r.paidAt) },
          { label: 'Items', render: (r) => r.items.length },
        ]}
      />

      <FormDialog
        open={formOpen}
        title="Pay out commissions"
        description="Pick a coach, then choose which pending commissions this payout covers. You will check the total before saving."
        submitLabel="Review payout"
        pendingLabel="Checking…"
        onClose={() => setFormOpen(false)}
        onSubmit={review}
      >
        <Field label="Coach">
          <Select required value={trainerId} onChange={(e) => setTrainerId(e.target.value)}>
            <option value="">Choose a coach…</option>
            {(trainers.data?.data ?? []).map((t) => (
              <option key={t.userId} value={t.userId}>
                {t.user.name}
              </option>
            ))}
          </Select>
        </Field>

        {trainerId && loadingPending && <p className="text-sm text-muted">Loading pending commissions…</p>}
        {trainerId && pendingError && (
          <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm font-semibold text-danger-text">
            {pendingError}
          </p>
        )}
        {trainerId && !loadingPending && !pendingError && pending.length === 0 && (
          <p className="rounded-lg bg-background px-3 py-2 text-sm">
            {trainer?.user.name} has no pending commissions right now.
          </p>
        )}
        {pending.length > 0 && (
          <fieldset>
            <legend className="mb-1 text-sm font-semibold">Pending commissions</legend>
            <Checkbox
              label={`Select all (${pending.length})`}
              checked={selectedIds.length === pending.length}
              onChange={(checked) => setSelectedIds(checked ? pending.map((c) => c.id) : [])}
            />
            <div className="max-h-56 overflow-y-auto rounded-lg border border-border px-3">
              {pending.map((c) => (
                <Checkbox
                  key={c.id}
                  label={`${c.session.member.name} — ${formatDate(c.createdAt)} — ${formatMoney(c.amount)}`}
                  checked={selectedIds.includes(c.id)}
                  onChange={(checked) => toggle(c.id, checked)}
                />
              ))}
            </div>
            <p className="mt-2 text-sm">
              {selectedIds.length} of {pending.length} selected — total{' '}
              <strong className="tabular-nums">{formatMoney(total)}</strong>
            </p>
          </fieldset>
        )}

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
        title="Check before paying out"
        description="These commissions are marked paid as soon as you save, and the coach gets notified."
        submitLabel="Save payout"
        pendingLabel="Saving…"
        onClose={closeConfirm}
        onSubmit={save}
      >
        <div className="grid gap-2 rounded-lg bg-background p-4 text-sm">
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-muted">Coach</span>
            <span className="font-semibold">{trainer?.user.name}</span>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-muted">Commissions</span>
            <span className="font-semibold">{selectedIds.length}</span>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-muted">Method</span>
            <span className="font-semibold">{methodLabel(method)}</span>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-muted">Total</span>
            <span className="text-base font-extrabold tabular-nums">{formatMoney(total)}</span>
          </div>
        </div>
      </FormDialog>
    </div>
  );
}
