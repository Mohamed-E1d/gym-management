'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import { Field, FormDialog, Notice, Select } from '@/components/crud';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/badge';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { api, startCheckout } from '@/lib/api';
import { useRouter } from 'next/navigation';
import { useApi } from '@/lib/use-api';
import { formatDate, formatMoney } from '@/lib/format';

export default function MembershipPage() {
  const router = useRouter();
  const [payingId, setPayingId] = useState('');
  const memberships = useApi<{ data: any[] }>('/api/v1/member/membership');
  const plans = useApi<{ data: any[] }>('/api/v1/public/plans');
  const [open, setOpen] = useState(false);
  const [planId, setPlanId] = useState('');
  const [notice, setNotice] = useState('');

  if (memberships.loading || plans.loading) return <LoadingState />;
  if (memberships.error) return <ErrorState message={memberships.error} onRetry={memberships.reload} />;
  if (plans.error) return <ErrorState message={plans.error} onRetry={plans.reload} />;

  const rows = memberships.data?.data ?? [];
  const planOptions = plans.data?.data ?? [];
  const active = rows.find((r) => (r.status === 'ACTIVE' || r.status === 'FROZEN') && new Date(r.endDate) >= new Date());
  const pending = rows.find((r) => r.status === 'PENDING_PAYMENT');
  const chosen = planOptions.find((p) => p.id === planId);

  function openRequest() {
    setNotice('');
    // التجديد بيبدأ من نفس الباقة الحالية، والعضو يقدر يغيرها
    setPlanId(active?.planId ?? planOptions[0]?.id ?? '');
    setOpen(true);
  }

  async function submit() {
    if (!planId) throw new Error('Pick a plan first.');
    const res = await api<any>('/api/v1/member/membership/request', {
      method: 'POST',
      body: JSON.stringify({ planId }),
    });
    const membershipId = res.data?.id ?? res.id;
    if (membershipId) { router.push(await startCheckout({ membershipId })); return; }
    setNotice('Plan requested. You can pay for it from here once it shows as waiting for payment.');
    await memberships.reload();
  }

  const columns = [
    { label: 'Plan', render: (r: any) => r.plan.name },
    { label: 'Start', render: (r: any) => formatDate(r.startDate) },
    { label: 'End', render: (r: any) => formatDate(r.endDate) },
    { label: 'Price', render: (r: any) => formatMoney(r.priceSnapshot) },
    { label: 'Installments', render: (r: any) => r.installmentCount > 1 ? `${r.installmentCount} × ${formatMoney(r.installmentAmount)}` : 'Paid in full' },
    { label: 'Status', render: (r: any) => <StatusBadge status={r.status} /> },
  ];

  return (
    <section>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">My membership</h1>
          <p className="text-muted">
            {active
              ? active.status === 'FROZEN' ? `Your membership is frozen — the end date moves by the frozen days.` : `You're covered until ${formatDate(active.endDate)}.`
              : 'No active membership right now.'}
          </p>
        </div>
        <div className="ms-auto">
          <Button onClick={openRequest} disabled={planOptions.length === 0}>
            {active ? 'Renew membership' : 'Request a plan'}
          </Button>
        </div>
      </div>

      <Notice>{notice}</Notice>

      {pending && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg bg-warning/10 px-3 py-2 text-sm font-semibold text-warning-text">
          <span>Your {pending.plan.name} ({formatMoney(pending.priceSnapshot)}) is waiting for payment.</span>
          <Button className="ms-auto" disabled={payingId === pending.id} onClick={async () => {
            setPayingId(pending.id);
            try { router.push(await startCheckout({ membershipId: pending.id })); }
            catch (err) { setNotice(err instanceof Error ? err.message : 'Could not start the payment.'); setPayingId(''); }
          }}>{payingId === pending.id ? 'Opening payment…' : 'Pay online'}</Button>
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyState text="You haven't had a membership yet. Request a plan to get started." />
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded-2xl border border-border bg-surface md:block">
            <table className="w-full text-start text-sm">
              <thead>
                <tr className="border-b border-border text-muted">
                  {columns.map((c) => (
                    <th key={c.label} className="px-4 py-3 text-start font-semibold">
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-b border-border last:border-0">
                    {columns.map((c) => (
                      <td key={c.label} className="px-4 py-3">
                        {c.render(row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid gap-3 md:hidden">
            {rows.map((row) => (
              <Card key={row.id} className="grid gap-1.5 p-4">
                {columns.map((c) => (
                  <div key={c.label} className="flex items-center justify-between gap-3 text-sm">
                    <span className="font-semibold text-muted">{c.label}</span>
                    <span>{c.render(row)}</span>
                  </div>
                ))}
              </Card>
            ))}
          </div>
        </>
      )}

      <FormDialog
        open={open}
        title={active ? 'Renew your membership' : 'Request a plan'}
        description={
          active
            ? 'The new period starts after your current one ends, so you don’t lose any days.'
            : 'Pick a plan and we’ll hold the request for you.'
        }
        submitLabel={active ? 'Renew and pay online' : 'Continue to payment'}
        pendingLabel="Opening payment…"
        onClose={() => setOpen(false)}
        onSubmit={submit}
      >
        <Field label="Plan">
          <Select value={planId} onChange={(e) => setPlanId(e.target.value)} required>
            <option value="">Choose a plan</option>
            {planOptions.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.name} — {plan.durationDays} days — {formatMoney(plan.price)}
              </option>
            ))}
          </Select>
        </Field>
        {chosen && (
          <p className="rounded-lg bg-background px-3 py-2 text-sm text-muted">
            {chosen.name} for {chosen.durationDays} days comes to{' '}
            <strong className="text-foreground">{formatMoney(chosen.price)}</strong>. Next step is
            the payment screen; your membership activates as soon as it goes through.
          </p>
        )}
      </FormDialog>
    </section>
  );
}
