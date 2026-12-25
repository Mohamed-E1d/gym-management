'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import { ListPage } from '@/components/list-page';
import { Field, FormDialog, Input, Notice, RowActions, Select, SmallButton } from '@/components/crud';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/badge';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { formatDate, formatMoney } from '@/lib/format';
import { useLocale } from '@/lib/i18n';
import { isolate, dataName } from '@/components/display';

export default function MembershipsPage() {
  const { t } = useLocale();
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
    const res = await api<{ data: any }>(`/api/v1/admin/memberships/${renewing.id}/renew`, {
      method: 'POST',
      body: JSON.stringify({ planId: renewPlanId }),
    });
    refresh(
      `${t('app.renewed_for_b1c3fe', { v0: renewing.member.name, v1: dataName(t, res.data.plan?.name) || t('app.new_membership_6e4dcd') })} ` +
        `${t('app.from_to_5fb0b5', { v0: formatDate(res.data.startDate), v1: formatDate(res.data.endDate) })} ` +
        t('app.waiting_for_payment_d74c98', { v0: formatMoney(res.data.priceSnapshot) }),
    );
    setRenewing(null);
  }

  async function cancel() {
    await api(`/api/v1/admin/memberships/${cancelling.id}/cancel`, { method: 'POST' });
    refresh(t('app.membership_cancelled_for_payments_already_8cc043', { v0: cancelling.member.name }));
    setCancelling(null);
  }

  return (
    <div>
      <Notice>{notice}</Notice>
      <ListPage<any>
        key={refreshKey}
        title={t('app.memberships_a7a7b2')}
        endpoint="/api/v1/admin/memberships?pageSize=50"
        actions={<Button onClick={() => setCreateOpen(true)}>{t('app.new_membership_172fbf')}</Button>}
        columns={[
          { label: t('app.member_858ba4'), render: (r) => r.member.name },
          { label: t('app.plan_0b6cbd'), render: (r) => dataName(t, r.plan.name) },
          { label: t('app.start_a6122a'), render: (r) => <bdi dir="ltr">{formatDate(r.startDate)}</bdi> },
          { label: t('app.end_87557f'), render: (r) => <bdi dir="ltr">{formatDate(r.endDate)}</bdi> },
          { label: t('app.price_360114'), render: (r) => <bdi dir="ltr">{formatMoney(r.priceSnapshot)}</bdi> },
          { label: t('app.installments_ba5376'), render: (r) => (r.installmentCount > 1 ? <bdi dir="ltr">{`${r.installmentCount} × ${formatMoney(r.installmentAmount)}`}</bdi> : '—') },
          { label: t('app.status_ec53a8'), render: (r) => <StatusBadge status={r.status} /> },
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
                      setRenewPlanId(r.planId ?? r.plan.id);
                    }}
                  >
                    {t('app.renew_0b9feb')}</SmallButton>
                  {r.status === 'ACTIVE' && (
                    <SmallButton onClick={() => { setFreezeDays('14'); setFreezing(r); }}>{t('app.freeze_654670')}</SmallButton>
                  )}
                  {r.status === 'FROZEN' && (
                    <SmallButton onClick={async () => {
                      try {
                        await api(`/api/v1/admin/memberships/${r.id}/unfreeze`, { method: 'POST', body: '{}' });
                        refresh(t('app.s_membership_is_active_again_015402', { v0: r.member.name }));
                      } catch (err) { setNotice(err instanceof Error ? err.message : t('app.could_not_unfreeze_06fc80')); }
                    }}>{t('app.unfreeze_94ace1')}</SmallButton>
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
        submitLabel={t('app.renew_0b9feb')}
        onClose={() => setRenewing(null)}
        onSubmit={renew}
      >
        <Field label={t('app.plan_0b6cbd')}>
          <Select required value={renewPlanId} onChange={(e) => setRenewPlanId(e.target.value)}>
            <option value="">{t('app.choose_a_plan_74274c')}</option>
            {activePlans.map((p) => (
              <option key={p.id} value={p.id}>
                {dataName(t, p.name)} — {isolate(formatMoney(p.price))} / {p.durationDays} {' '}{t('app.days_44fdec')}</option>
            ))}
          </Select>
        </Field>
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
    </div>
  );
}
