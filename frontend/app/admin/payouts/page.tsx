'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useRef, useState } from 'react';
import { ListPage } from '@/components/list-page';
import { Checkbox, Field, FormDialog, Notice, Select } from '@/components/crud';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { formatDate, formatMoney } from '@/lib/format';
import { useLocale } from '@/lib/i18n';
import { enumText, type Translate, errorText } from '@/components/display';

const METHODS = [
  { value: 'CASH' },
  { value: 'CARD_POS' },
  { value: 'INSTAPAY' },
  { value: 'BANK_TRANSFER' },
];

function methodLabel(value: string, t: Translate) {
  return enumText(t, value);
}

export default function PayoutsPage() {
  const { locale, t } = useLocale();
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
          setPendingError(err instanceof Error ? err.message : t('app.could_not_load_pending_commissions_a5f6d1'));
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
    if (!trainerId) throw new Error(t('app.choose_a_coach_first_d7b1e7'));
    if (selectedIds.length === 0) throw new Error(t('app.pick_at_least_one_pending_b94976'));
    setConfirmOpen(true);
  }

  async function save() {
    const res = await api<{ data: any }>('/api/v1/admin/payouts', {
      method: 'POST',
      body: JSON.stringify({ trainerId, commissionIds: selectedIds, method }),
    });
    savedRef.current = true;
    setNotice(
      `${t('app.paid_to_84496f', { v0: formatMoney(res.data.totalAmount), v1: trainer?.user.name ?? t('app.the_coach_d406bc') })} ` +
        t('app.by_commission_settled_3031af', { v0: methodLabel(method, t), v1: selectedIds.length, v2: selectedIds.length === 1 ? '' : 's' }),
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
        title={t('app.payouts_43762a')}
        endpoint="/api/v1/admin/payouts"
        actions={<Button onClick={openForm}>{t('app.pay_out_commissions_5af366')}</Button>}
        columns={[
          { label: t('app.coach_a8cbab'), render: (r) => r.trainer.user.name },
          { label: t('app.total_96b014'), render: (r) => <bdi dir="ltr">{formatMoney(r.totalAmount)}</bdi> },
          { label: t('app.method_4c3880'), render: (r) => methodLabel(r.method, t) },
          { label: t('app.paid_e0010a'), render: (r) => <bdi dir="ltr">{formatDate(r.paidAt)}</bdi> },
          { label: t('app.items_9dea40'), render: (r) => r.items.length },
        ]}
      />

      <FormDialog
        open={formOpen}
        title={t('app.pay_out_commissions_5af366')}
        description={t('app.pick_a_coach_then_choose_d96915')}
        submitLabel={t('app.review_payout_a59d91')}
        pendingLabel={t('app.checking_cbe701')}
        onClose={() => setFormOpen(false)}
        onSubmit={review}
      >
        <Field label={t('app.coach_a8cbab')}>
          <Select required value={trainerId} onChange={(e) => setTrainerId(e.target.value)}>
            <option value="">{t('app.choose_a_coach_264085')}</option>
            {(trainers.data?.data ?? []).map((trainer) => (
              <option key={trainer.userId} value={trainer.userId}>
                {trainer.user.name}
              </option>
            ))}
          </Select>
        </Field>

        {trainerId && loadingPending && <p className="text-sm text-muted">{t('app.loading_pending_commissions_9b4334')}</p>}
        {trainerId && pendingError && (
          <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm font-semibold text-danger-text">
            {errorText(t, locale, pendingError)}
          </p>
        )}
        {trainerId && !loadingPending && !pendingError && pending.length === 0 && (
          <p className="rounded-lg bg-background px-3 py-2 text-sm">
            {trainer?.user.name} {' '}{t('app.has_no_pending_commissions_right_0186e2')}</p>
        )}
        {pending.length > 0 && (
          <fieldset>
            <legend className="mb-1 text-sm font-semibold">{t('app.pending_commissions_b5e732')}</legend>
            <Checkbox
              label={t('app.select_all_6714fc', { v0: pending.length })}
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
              {selectedIds.length} {' '}{t('app.of_8bf885')}{' '}{pending.length} {' '}{t('app.selected_total_837ae8')}{' '}
              <strong className="tabular-nums"><bdi dir="ltr">{formatMoney(total)}</bdi></strong>
            </p>
          </fieldset>
        )}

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
        title={t('app.check_before_paying_out_2cfb14')}
        description={t('app.these_commissions_are_marked_paid_5c7156')}
        submitLabel={t('app.save_payout_31b320')}
        pendingLabel={t('app.saving_eedf6b')}
        onClose={closeConfirm}
        onSubmit={save}
      >
        <div className="grid gap-2 rounded-lg bg-background p-4 text-sm">
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-muted">{t('app.coach_a8cbab')}</span>
            <span className="font-semibold">{trainer?.user.name}</span>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-muted">{t('app.commissions_62cc48')}</span>
            <span className="font-semibold">{selectedIds.length}</span>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-muted">{t('app.method_4c3880')}</span>
            <span className="font-semibold">{methodLabel(method, t)}</span>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-muted">{t('app.total_96b014')}</span>
            <span className="text-base font-extrabold tabular-nums"><bdi dir="ltr">{formatMoney(total)}</bdi></span>
          </div>
        </div>
      </FormDialog>
    </div>
  );
}
