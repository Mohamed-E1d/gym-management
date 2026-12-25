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

export default function MembershipsPage() {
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
    if (!memberId) throw new Error('Choose a member first.');
    if (!planId) throw new Error('Choose a plan first.');
    const res = await api<{ data: any }>('/api/v1/admin/memberships', {
      method: 'POST',
      body: JSON.stringify({ memberId, planId, installmentCount: Math.max(1, Number(installmentCount) || 1) }),
    });
    const member = (members.data?.data ?? []).find((m) => m.id === memberId);
    setMemberId('');
    setPlanId('');
    setInstallmentCount('1');
    refresh(
      `${res.data.plan?.name ?? 'Membership'} created for ${member?.name ?? 'the member'} — ` +
        `${formatMoney(res.data.priceSnapshot)}, waiting for payment. Record the payment from the Payments screen.`,
    );
  }

  async function renew() {
    if (!renewPlanId) throw new Error('Choose a plan first.');
    const res = await api<{ data: any }>(`/api/v1/admin/memberships/${renewing.id}/renew`, {
      method: 'POST',
      body: JSON.stringify({ planId: renewPlanId }),
    });
    refresh(
      `Renewed for ${renewing.member.name}: ${res.data.plan?.name ?? 'new membership'} ` +
        `from ${formatDate(res.data.startDate)} to ${formatDate(res.data.endDate)}, ` +
        `${formatMoney(res.data.priceSnapshot)} waiting for payment.`,
    );
    setRenewing(null);
  }

  async function cancel() {
    await api(`/api/v1/admin/memberships/${cancelling.id}/cancel`, { method: 'POST' });
    refresh(`Membership cancelled for ${cancelling.member.name}. Payments already recorded stay in the history.`);
    setCancelling(null);
  }

  return (
    <div>
      <Notice>{notice}</Notice>
      <ListPage<any>
        key={refreshKey}
        title="Memberships"
        endpoint="/api/v1/admin/memberships?pageSize=50"
        actions={<Button onClick={() => setCreateOpen(true)}>New membership</Button>}
        columns={[
          { label: 'Member', render: (r) => r.member.name },
          { label: 'Plan', render: (r) => r.plan.name },
          { label: 'Start', render: (r) => formatDate(r.startDate) },
          { label: 'End', render: (r) => formatDate(r.endDate) },
          { label: 'Price', render: (r) => formatMoney(r.priceSnapshot) },
          { label: 'Installments', render: (r) => (r.installmentCount > 1 ? `${r.installmentCount} × ${formatMoney(r.installmentAmount)}` : '—') },
          { label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
          {
            label: 'Actions',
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
                    Renew
                  </SmallButton>
                  {r.status === 'ACTIVE' && (
                    <SmallButton onClick={() => { setFreezeDays('14'); setFreezing(r); }}>Freeze</SmallButton>
                  )}
                  {r.status === 'FROZEN' && (
                    <SmallButton onClick={async () => {
                      try {
                        await api(`/api/v1/admin/memberships/${r.id}/unfreeze`, { method: 'POST', body: '{}' });
                        refresh(`${r.member.name}'s membership is active again.`);
                      } catch (err) { setNotice(err instanceof Error ? err.message : 'Could not unfreeze.'); }
                    }}>Unfreeze</SmallButton>
                  )}
                  <SmallButton onClick={() => { setToMemberId(''); setTransferring(r); }}>Transfer</SmallButton>
                  <SmallButton variant="ghost" onClick={() => setCancelling(r)}>
                    Cancel
                  </SmallButton>
                </RowActions>
              ),
          },
        ]}
      />

      <FormDialog
        open={createOpen}
        title="New membership"
        description="The membership starts as pending payment until you record the payment."
        submitLabel="Create membership"
        onClose={() => setCreateOpen(false)}
        onSubmit={create}
      >
        <Field label="Member">
          <Select required value={memberId} onChange={(e) => setMemberId(e.target.value)}>
            <option value="">Choose a member…</option>
            {(members.data?.data ?? []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} — {m.email}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Plan">
          <Select required value={planId} onChange={(e) => setPlanId(e.target.value)}>
            <option value="">Choose a plan…</option>
            {activePlans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} — {formatMoney(p.price)} / {p.durationDays} days
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Installments" hint="1 means paid in full. More splits the price into equal monthly payments.">
          <Select value={installmentCount} onChange={(e) => setInstallmentCount(e.target.value)}>
            <option value="1">Paid in full</option>
            <option value="2">2 installments</option>
            <option value="3">3 installments</option>
            <option value="4">4 installments</option>
            <option value="6">6 installments</option>
            <option value="12">12 installments</option>
          </Select>
        </Field>
        {chosenPlan && Number(installmentCount) > 1 && (
          <p className="rounded-lg bg-background px-3 py-2 text-sm">
            {installmentCount} payments of about <strong>{formatMoney(Number(chosenPlan.price) / Number(installmentCount))}</strong>.
          </p>
        )}
        {chosenPlan && (
          <p className="rounded-lg bg-background px-3 py-2 text-sm">
            {chosenPlan.name}: <strong>{formatMoney(chosenPlan.price)}</strong> for {chosenPlan.durationDays} days.
            If the member already has an active membership, this one starts after it ends.
          </p>
        )}
      </FormDialog>

      <FormDialog
        open={Boolean(renewing)}
        title="Renew membership"
        description={
          renewing
            ? `${renewing.member.name} — current ${renewing.plan.name} ends ${formatDate(renewing.endDate)}. ` +
              'The renewal starts after the current end date while it is still active.'
            : undefined
        }
        submitLabel="Renew"
        onClose={() => setRenewing(null)}
        onSubmit={renew}
      >
        <Field label="Plan">
          <Select required value={renewPlanId} onChange={(e) => setRenewPlanId(e.target.value)}>
            <option value="">Choose a plan…</option>
            {activePlans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} — {formatMoney(p.price)} / {p.durationDays} days
              </option>
            ))}
          </Select>
        </Field>
        {renewPlan && (
          <p className="rounded-lg bg-background px-3 py-2 text-sm">
            {renewPlan.name}: <strong>{formatMoney(renewPlan.price)}</strong> for {renewPlan.durationDays} days,
            waiting for payment once created.
          </p>
        )}
      </FormDialog>

      <FormDialog
        open={Boolean(cancelling)}
        title="Cancel this membership?"
        description={
          cancelling
            ? `${cancelling.member.name} — ${cancelling.plan.name}, ends ${formatDate(cancelling.endDate)}. ` +
              'The member loses access, but payments already recorded stay in the financial history.'
            : undefined
        }
        submitLabel="Cancel membership"
        pendingLabel="Cancelling…"
        destructive
        onClose={() => setCancelling(null)}
        onSubmit={cancel}
      >
        <p className="text-sm text-muted">This cannot be undone from here — you would create a new membership instead.</p>
      </FormDialog>

      <FormDialog
        open={Boolean(freezing)}
        title="Freeze membership"
        description={freezing ? `${freezing.member.name} — ${freezing.plan.name}. The end date moves forward by the frozen days, so no paid days are lost.` : undefined}
        submitLabel="Freeze"
        pendingLabel="Freezing…"
        onClose={() => setFreezing(null)}
        onSubmit={async () => {
          const days = Number(freezeDays);
          if (!Number.isInteger(days) || days < 1) throw new Error('Enter how many days to freeze, at least 1.');
          await api(`/api/v1/admin/memberships/${freezing.id}/freeze`, { method: 'POST', body: JSON.stringify({ days }) });
          refresh(`${freezing.member.name}'s membership is frozen for ${days} days.`);
          setFreezing(null);
        }}
      >
        <Field label="Freeze for (days)">
          <Input type="number" min={1} step={1} inputMode="numeric" required value={freezeDays} onChange={(e) => setFreezeDays(e.target.value)} />
        </Field>
      </FormDialog>

      <FormDialog
        open={Boolean(transferring)}
        title="Transfer membership"
        description={transferring ? `Move ${transferring.member.name}'s ${transferring.plan.name} membership (ends ${formatDate(transferring.endDate)}) to another member.` : undefined}
        submitLabel="Transfer"
        pendingLabel="Transferring…"
        onClose={() => setTransferring(null)}
        onSubmit={async () => {
          if (!toMemberId) throw new Error('Choose who receives this membership.');
          await api(`/api/v1/admin/memberships/${transferring.id}/transfer`, { method: 'POST', body: JSON.stringify({ toMemberId }) });
          const target = (members.data?.data ?? []).find((m) => m.id === toMemberId);
          refresh(`Membership transferred to ${target?.name ?? 'the other member'}.`);
          setTransferring(null);
        }}
      >
        <Field label="Transfer to">
          <Select required value={toMemberId} onChange={(e) => setToMemberId(e.target.value)}>
            <option value="">Choose a member…</option>
            {(members.data?.data ?? []).filter((m) => m.id !== transferring?.memberId && m.id !== transferring?.member?.id).map((m) => (
              <option key={m.id} value={m.id}>{m.name} — {m.email}</option>
            ))}
          </Select>
        </Field>
      </FormDialog>
    </div>
  );
}
