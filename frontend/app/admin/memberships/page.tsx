'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import { ListPage } from '@/components/list-page';
import { Field, FormDialog, Input, Notice, RowActions, Select, SmallButton } from '@/components/crud';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/badge';
import { api, ApiClientError } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { formatDate, formatMoney } from '@/lib/format';
import { useLocale } from '@/lib/i18n';
import { isolate, dataName, enumText } from '@/components/display';
import { Banner, dashError, daysLeftText, useTxt } from '@/components/dashboard-shared';

export default function MembershipsPage() {
  const { locale, t } = useLocale();
  const x = useTxt();
  const members = useApi<{ data: any[] }>('/api/v1/admin/members?pageSize=100');
  const plans = useApi<{ data: any[] }>('/api/v1/admin/membership-plans');
  const activePlans = (plans.data?.data ?? []).filter((p) => p.isActive);

  const [notice, setNotice] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const [createOpen, setCreateOpen] = useState(false);
  const [memberId, setMemberId] = useState('');
  const [planId, setPlanId] = useState('');

  const [renewing, setRenewing] = useState<any | null>(null);
  const [renewPlanId, setRenewPlanId] = useState('');
  const [renewAmount, setRenewAmount] = useState('');
  const [renewMethod, setRenewMethod] = useState('CASH');
  const [renewPending, setRenewPending] = useState<any | null>(null);
  const [unfreezing, setUnfreezing] = useState<any | null>(null);
  const [pageError, setPageError] = useState('');

  const [cancelling, setCancelling] = useState<any | null>(null);
  const [installmentCount, setInstallmentCount] = useState('1');
  const [freezing, setFreezing] = useState<any | null>(null);
  const [freezeDays, setFreezeDays] = useState('14');
  const [transferring, setTransferring] = useState<any | null>(null);
  const [toMemberId, setToMemberId] = useState('');

  const chosenPlan = activePlans.find((p) => p.id === planId);
  const renewPlan = activePlans.find((p) => p.id === renewPlanId);

  function refresh(message: string) {
    setNotice(message);
    setRefreshKey((k) => k + 1);
  }

  async function create() {
    if (!memberId) throw new Error(t('app.choose_a_member_first_3fdcc6'));
    if (!planId) throw new Error(t('app.choose_a_plan_first_0ca759'));
    const res = await api<{ data: any }>('/api/v1/admin/memberships', {
      method: 'POST',
      body: JSON.stringify({ memberId, planId, installmentCount: Math.max(1, Number(installmentCount) || 1) }),
    });
    const member = (members.data?.data ?? []).find((m) => m.id === memberId);
    setMemberId('');
    setPlanId('');
    setInstallmentCount('1');
    refresh(
      `${t('app.created_for_48bd5c', { v0: dataName(t, res.data.plan?.name) || t('app.membership_77a3f5'), v1: member?.name ?? t('app.the_member_917808') })} ` +
        t('app.waiting_for_payment_record_the_a76132', { v0: formatMoney(res.data.priceSnapshot) }),
    );
  }

  async function renew() {
    if (!renewPlanId) throw new Error(t('app.choose_a_plan_first_0ca759'));
    if (!(Number(renewAmount) > 0)) throw new Error(x('اكتب مبلغ الدفع (أكبر من صفر) — التجديد بيتم مع الدفع.', 'Enter the payment amount (more than zero) — renewal happens with payment.'));
    let membership = renewPending;
    try {
      if (!membership) {
        const res = await api<{ data: any }>(`/api/v1/admin/memberships/${renewing.id}/renew`, {
          method: 'POST',
          body: JSON.stringify({ planId: renewPlanId }),
        });
        membership = res.data;
        setRenewPending(membership);
      }
      const pay = await api<{ data: any }>('/api/v1/admin/payments', {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({ membershipId: membership.id, amount: Number(renewAmount), method: renewMethod }),
      });
      refresh(
        x(`اتجددت عضوية ${renewing.member.name} (${dataName(t, membership.plan?.name) || ''}) من ${formatDate(membership.startDate)} لحد ${formatDate(membership.endDate)}، واتدفع ${formatMoney(pay.data.amount)} ${enumText(t, pay.data.method)} — إيصال ${pay.data.receiptNumber}.`,
          `Renewed ${renewing.member.name} (${dataName(t, membership.plan?.name) || ''}) ${formatDate(membership.startDate)} – ${formatDate(membership.endDate)}, paid ${formatMoney(pay.data.amount)} ${enumText(t, pay.data.method)} — receipt ${pay.data.receiptNumber}.`),
      );
      setRenewPending(null);
      setRenewing(null);
    } catch (err) {
      if (membership) {
        setPageError(x('التجديد اتعمل ولسه مستني الدفع — ما اتسجلش دفع. أكّد تاني وهنسجّل الدفع بس من غير تجديد جديد.',
          'Renewal created and awaiting payment — no payment recorded. Confirm again to record only the payment.'));
      }
      throw new Error(dashError(err, locale, renewing?.member?.name));
    }
  }

  async function cancel() {
    await api(`/api/v1/admin/memberships/${cancelling.id}/cancel`, { method: 'POST' });
    refresh(t('app.membership_cancelled_for_payments_already_8cc043', { v0: cancelling.member.name }));
    setCancelling(null);
  }

  return (
    <div>
      <Notice>{notice}</Notice>
      {pageError && <Banner tone="danger">{pageError}</Banner>}
      <ListPage<any>
        key={refreshKey}
        title={t('app.memberships_a7a7b2')}
        endpoint="/api/v1/admin/memberships?pageSize=50"
        actions={<Button onClick={() => setCreateOpen(true)}>{t('app.new_membership_172fbf')}</Button>}
        columns={[
          { label: t('app.member_858ba4'), render: (r) => r.member.name },
          { label: t('app.plan_0b6cbd'), render: (r) => dataName(t, r.plan.name) },
          { label: t('app.start_a6122a'), render: (r) => <bdi dir="ltr">{formatDate(r.startDate)}</bdi> },
          { label: t('app.end_87557f'), render: (r) => (
        <span><bdi dir="ltr">{formatDate(r.endDate)}</bdi>
          <span className="block text-xs font-semibold text-muted">{daysLeftText(locale, r.endDate)}</span></span>
      ) },
          { label: t('app.price_360114'), render: (r) => <bdi dir="ltr">{formatMoney(r.priceSnapshot)}</bdi> },
          { label: t('app.installments_ba5376'), render: (r) => (r.installmentCount > 1 ? <bdi dir="ltr">{`${r.installmentCount} × ${formatMoney(r.installmentAmount)}`}</bdi> : '—') },
          { label: t('app.status_ec53a8'), render: (r) => <StatusBadge status={r.effectiveStatus ?? r.status} /> },
          {
            label: t('app.actions_06df33'),
            render: (r) =>
              r.status === 'CANCELLED' ? (
                <span className="text-muted">—</span>
              ) : (
                <RowActions>
                  <SmallButton
                    onClick={() => {
                      setRenewing(r);
                      setRenewPending(null);
                      setRenewPlanId(r.planId ?? r.plan.id);
                      setRenewAmount(String(Number(r.plan?.price ?? r.priceSnapshot)));
                      setRenewMethod('CASH');
                    }}
                  >
                    {t('app.renew_0b9feb')}</SmallButton>
                  {r.status === 'ACTIVE' && (
                    <SmallButton onClick={() => { setFreezeDays('14'); setFreezing(r); }}>{t('app.freeze_654670')}</SmallButton>
                  )}
                  {r.status === 'FROZEN' && (
                    <SmallButton onClick={() => setUnfreezing(r)}>{x('إعادة تفعيل (فك تجميد)…', 'Reactivate (unfreeze)…')}</SmallButton>
                  )}
                  <SmallButton onClick={() => { setToMemberId(''); setTransferring(r); }}>{t('app.transfer_695081')}</SmallButton>
                  <SmallButton variant="ghost" onClick={() => setCancelling(r)}>
                    {t('app.cancel_ea4788')}</SmallButton>
                </RowActions>
              ),
          },
        ]}
      />

      <FormDialog
        open={createOpen}
        title={t('app.new_membership_172fbf')}
        description={t('app.the_membership_starts_as_pending_9d2d74')}
        submitLabel={t('app.create_membership_10fc71')}
        onClose={() => setCreateOpen(false)}
        onSubmit={create}
      >
        <Field label={t('app.member_858ba4')}>
          <Select required value={memberId} onChange={(e) => setMemberId(e.target.value)}>
            <option value="">{t('app.choose_a_member_de0666')}</option>
            {(members.data?.data ?? []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} — {isolate(m.email)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('app.plan_0b6cbd')}>
          <Select required value={planId} onChange={(e) => setPlanId(e.target.value)}>
            <option value="">{t('app.choose_a_plan_74274c')}</option>
            {activePlans.map((p) => (
              <option key={p.id} value={p.id}>
                {dataName(t, p.name)} — {isolate(formatMoney(p.price))} / {p.durationDays} {' '}{t('app.days_44fdec')}</option>
            ))}
          </Select>
        </Field>
        <Field label={t('app.installments_ba5376')} hint={t('app.n_1_means_paid_in_full_fa029c')}>
          <Select value={installmentCount} onChange={(e) => setInstallmentCount(e.target.value)}>
            <option value="1">{t('app.paid_in_full_e56235')}</option>
            <option value="2">{t('app.n_2_installments_7bd414')}</option>
            <option value="3">{t('app.n_3_installments_dbd370')}</option>
            <option value="4">{t('app.n_4_installments_4147ef')}</option>
            <option value="6">{t('app.n_6_installments_40c5ac')}</option>
            <option value="12">{t('app.n_12_installments_9ed230')}</option>
          </Select>
        </Field>
        {chosenPlan && Number(installmentCount) > 1 && (
          <p className="rounded-lg bg-background px-3 py-2 text-sm">
            {installmentCount} {' '}{t('app.payments_of_about_6cf588')}{' '}<strong><bdi dir="ltr">{formatMoney(Number(chosenPlan.price) / Number(installmentCount))}</bdi></strong>.
          </p>
        )}
        {chosenPlan && (
          <p className="rounded-lg bg-background px-3 py-2 text-sm">
            {dataName(t, chosenPlan.name)}: <strong><bdi dir="ltr">{formatMoney(chosenPlan.price)}</bdi></strong> {' '}{t('app.for_d55669')}{' '}{chosenPlan.durationDays} {' '}{t('app.days_if_the_member_already_342780')}</p>
        )}
      </FormDialog>

      <FormDialog
        open={Boolean(renewing)}
        title={t('app.renew_membership_02cbf2')}
        description={
          renewing
            ? `${t('app.current_ends_7c4d2e', { v0: renewing.member.name, v1: dataName(t, renewing.plan.name), v2: formatDate(renewing.endDate) })} ` +
              t('app.the_renewal_starts_after_the_7d1288')
            : undefined
        }
        submitLabel={x('جدّد وسجّل الدفع', 'Renew and record payment')}
        pendingLabel={x('بننفّذ…', 'Working…')}
        onClose={() => setRenewing(null)}
        onSubmit={renew}
      >
        <Field label={t('app.plan_0b6cbd')}>
          <Select required value={renewPlanId} onChange={(e) => {
            setRenewPlanId(e.target.value);
            const chosen = activePlans.find((p) => p.id === e.target.value);
            if (chosen) setRenewAmount(String(Number(chosen.price)));
          }}>
            <option value="">{t('app.choose_a_plan_74274c')}</option>
            {activePlans.map((p) => (
              <option key={p.id} value={p.id}>
                {dataName(t, p.name)} — {isolate(formatMoney(p.price))} / {p.durationDays} {' '}{t('app.days_44fdec')}</option>
            ))}
          </Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={x('المبلغ المدفوع دلوقتي (EGP)', 'Amount paid now (EGP)')}>
            <Input type="number" min={0} step="0.01" required value={renewAmount} onChange={(e) => setRenewAmount(e.target.value)} />
          </Field>
          <Field label={t('app.method_4c3880')}>
            <Select value={renewMethod} onChange={(e) => setRenewMethod(e.target.value)}>
              {['CASH', 'CARD_POS', 'INSTAPAY', 'BANK_TRANSFER'].map((m) => (
                <option key={m} value={m}>{enumText(t, m)}</option>
              ))}
            </Select>
          </Field>
        </div>
        {renewPlan && (
          <p className="rounded-lg bg-background px-3 py-2 text-sm">
            {dataName(t, renewPlan.name)}: <strong><bdi dir="ltr">{formatMoney(renewPlan.price)}</bdi></strong> {' '}{t('app.for_d55669')}{' '}{renewPlan.durationDays} {' '}{t('app.days_waiting_for_payment_once_3fc7f7')}</p>
        )}
      </FormDialog>

      <FormDialog
        open={Boolean(cancelling)}
        title={t('app.cancel_this_membership_a1429e')}
        description={
          cancelling
            ? `${t('app.ends_f026ce', { v0: cancelling.member.name, v1: dataName(t, cancelling.plan.name), v2: formatDate(cancelling.endDate) })} ` +
              t('app.the_member_loses_access_but_e40f4a')
            : undefined
        }
        submitLabel={t('app.cancel_membership_d7ba49')}
        pendingLabel={t('app.cancelling_9bdc91')}
        destructive
        onClose={() => setCancelling(null)}
        onSubmit={cancel}
      >
        <p className="text-sm text-muted">{t('app.this_cannot_be_undone_from_f08b7d')}</p>
      </FormDialog>

      <FormDialog
        open={Boolean(freezing)}
        title={t('app.freeze_membership_8b245f')}
        description={freezing ? t('app.the_end_date_moves_forward_f34c50', { v0: freezing.member.name, v1: dataName(t, freezing.plan.name) }) : undefined}
        submitLabel={t('app.freeze_654670')}
        pendingLabel={t('app.freezing_f7177d')}
        onClose={() => setFreezing(null)}
        onSubmit={async () => {
          const days = Number(freezeDays);
          if (!Number.isInteger(days) || days < 1) throw new Error(t('app.enter_how_many_days_to_35dad1'));
          await api(`/api/v1/admin/memberships/${freezing.id}/freeze`, { method: 'POST', body: JSON.stringify({ days }) });
          refresh(t('app.s_membership_is_frozen_for_e8432b', { v0: freezing.member.name, v1: days }));
          setFreezing(null);
        }}
      >
        <Field label={t('app.freeze_for_days_2afff7')}>
          <Input type="number" min={1} step={1} inputMode="numeric" required value={freezeDays} onChange={(e) => setFreezeDays(e.target.value)} />
        </Field>
      </FormDialog>

      <FormDialog
        open={Boolean(transferring)}
        title={t('app.transfer_membership_58c820')}
        description={transferring ? t('app.move_s_membership_ends_to_e2cbff', { v0: transferring.member.name, v1: dataName(t, transferring.plan.name), v2: formatDate(transferring.endDate) }) : undefined}
        submitLabel={t('app.transfer_695081')}
        pendingLabel={t('app.transferring_15d4df')}
        onClose={() => setTransferring(null)}
        onSubmit={async () => {
          if (!toMemberId) throw new Error(t('app.choose_who_receives_this_membership_598e24'));
          await api(`/api/v1/admin/memberships/${transferring.id}/transfer`, { method: 'POST', body: JSON.stringify({ toMemberId }) });
          const target = (members.data?.data ?? []).find((m) => m.id === toMemberId);
          refresh(t('app.membership_transferred_to_b499f6', { v0: target?.name ?? t('app.the_other_member_23f08c') }));
          setTransferring(null);
        }}
      >
        <Field label={t('app.transfer_to_19d422')}>
          <Select required value={toMemberId} onChange={(e) => setToMemberId(e.target.value)}>
            <option value="">{t('app.choose_a_member_de0666')}</option>
            {(members.data?.data ?? []).filter((m) => m.id !== transferring?.memberId && m.id !== transferring?.member?.id).map((m) => (
              <option key={m.id} value={m.id}>{m.name} — {isolate(m.email)}</option>
            ))}
          </Select>
        </Field>
      </FormDialog>

      <FormDialog
        open={Boolean(unfreezing)}
        title={x('تأكيد إعادة تفعيل العضوية', 'Confirm reactivating membership')}
        description={unfreezing
          ? x(`عضوية ${unfreezing.member.name} (${dataName(t, unfreezing.plan.name)}) هترجع شغالة، وتاريخ الانتهاء هيتمدد بأيام التجميد (${unfreezing.frozenDays ?? '—'} يوم) عشان ما يخسرش أيام.`,
              `${unfreezing.member.name}’s membership (${dataName(t, unfreezing.plan.name)}) becomes active again, and the end date moves by the frozen days (${unfreezing.frozenDays ?? '—'}) so no days are lost.`)
          : undefined}
        submitLabel={x('أيوه، فعّل العضوية', 'Yes, reactivate')}
        pendingLabel={x('بنفعّل…', 'Reactivating…')}
        onClose={() => setUnfreezing(null)}
        onSubmit={async () => {
          if (!unfreezing) return;
          try {
            let res: { data: any };
            try {
              res = await api<{ data: any }>(`/api/v1/admin/memberships/${unfreezing.id}/reactivate`, { method: 'POST', body: '{}' });
            } catch (err) {
              if (!(err instanceof ApiClientError) || err.status !== 404) throw err;
              res = await api<{ data: any }>(`/api/v1/admin/memberships/${unfreezing.id}/unfreeze`, { method: 'POST', body: '{}' });
            }
            refresh(x(`اتفعّلت عضوية ${unfreezing.member.name} تاني ✓ وبقت تنتهي ${formatDate(res.data.endDate)} (${daysLeftText(locale, res.data.endDate)}).`,
              `${unfreezing.member.name}’s membership is active again ✓ now ends ${formatDate(res.data.endDate)} (${daysLeftText(locale, res.data.endDate)}).`));
            setUnfreezing(null);
          } catch (err) { throw new Error(dashError(err, locale, unfreezing.member.name)); }
        }}
      >
        <p className="text-sm text-muted">{x('بعد التفعيل العضو يقدر يدخل ويحجز على طول لو حسابه مش موقوف.', 'After reactivation the member can enter and book right away if their account is not suspended.')}</p>
      </FormDialog>
    </div>
  );
}
