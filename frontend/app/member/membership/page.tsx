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
import { useLocale } from '@/lib/i18n';
import { isolate, dataName } from '@/components/display';
import { Banner, dashError, daysLeftText, membershipState, useTxt } from '@/components/dashboard-shared';

export default function MembershipPage() {
  const { locale, t } = useLocale();
  const x = useTxt();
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
  const active = rows.find((r) => ((r.effectiveStatus ?? r.status) === 'ACTIVE' || (r.effectiveStatus ?? r.status) === 'FROZEN') && new Date(r.endDate) >= new Date());
  const pending = rows.find((r) => r.status === 'PENDING_PAYMENT');
  const chosen = planOptions.find((p) => p.id === planId);

  function openRequest() {
    setNotice('');
    // التجديد بيبدأ من نفس الباقة الحالية، والعضو يقدر يغيرها
    setPlanId(active?.planId ?? planOptions[0]?.id ?? '');
    setOpen(true);
  }

  async function submit() {
    if (!planId) throw new Error(t('app.pick_a_plan_first_d0e842'));
    const res = await api<any>('/api/v1/member/membership/request', {
      method: 'POST',
      body: JSON.stringify({ planId }),
    });
    const membershipId = res.data?.id ?? res.id;
    if (membershipId) {
      try { router.push(await startCheckout({ membershipId })); return; }
      catch {
        setNotice(x('طلب التجديد اتعمل ولسه مستني الدفع — ادفعه من الشريط اللي فوق أو من صفحة المدفوعات، والعضوية هتتفعل بعد الدفع.',
          'Renewal requested and awaiting payment — pay it from the banner above or the Payments page; the membership activates after payment.'));
        await memberships.reload();
        return;
      }
    }
    setNotice(t('app.plan_requested_you_can_pay_816cb6'));
    await memberships.reload();
  }

  const columns = [
    { label: t('app.plan_0b6cbd'), render: (r: any) => dataName(t, r.plan.name) },
    { label: t('app.start_a6122a'), render: (r: any) => <bdi dir="ltr">{formatDate(r.startDate)}</bdi> },
    { label: t('app.end_87557f'), render: (r: any) => (
      <span><bdi dir="ltr">{formatDate(r.endDate)}</bdi>
        <span className="block text-xs text-muted">{daysLeftText(locale, r.endDate)}</span></span>
    ) },
    { label: t('app.price_360114'), render: (r: any) => <bdi dir="ltr">{formatMoney(r.priceSnapshot)}</bdi> },
    { label: t('app.installments_ba5376'), render: (r: any) => r.installmentCount > 1 ? <bdi dir="ltr">{`${r.installmentCount} × ${formatMoney(r.installmentAmount)}`}</bdi> : t('app.paid_in_full_e56235') },
    { label: t('app.status_ec53a8'), render: (r: any) => <StatusBadge status={r.effectiveStatus ?? r.status} /> },
  ];

  return (
    <section>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">{t('app.my_membership_c744ae')}</h1>
          <p className="text-muted">
            {active
              ? active.status === 'FROZEN' ? t('app.your_membership_is_frozen_the_9029cd') : `${t('app.you_re_covered_until_e7b636', { v0: formatDate(active.endDate) })} (${daysLeftText(locale, active.endDate)})`
              : t('app.no_active_membership_right_now_6a60fa')}
          </p>
        </div>
        <div className="ms-auto">
          <Button onClick={openRequest} disabled={planOptions.length === 0}>
            {active ? t('app.renew_membership_02cbf2') : t('app.request_a_plan_5fc75c')}
          </Button>
        </div>
      </div>

      <Notice>{notice}</Notice>
      {!active && rows.some((r) => membershipState(r) === 'expired') && (
        <Banner tone="danger">
          {x('عضويتك منتهية — كود الدخول مخفي والحجز هيترفض. جدّد وادفع من زرار التجديد فوق وهيتفعل على طول.',
            'Your membership is expired — entry code hidden and booking will be refused. Renew and pay from the button above to reactivate right away.')}
        </Banner>
      )}
      {active && Number(active.outstanding ?? 0) > 0 && (
        <Banner tone="warning">
          {x(`لسه عليك مستحقات ${formatMoney(active.outstanding)} من عضويتك الحالية (تقسيط). ادفعها عند الاستقبال أو اسألهم عن طريقة الدفع.`,
            `You still owe ${formatMoney(active.outstanding)} on your current membership (installments). Pay at the front desk or ask them how to pay.`)}
        </Banner>
      )}

      {pending && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg bg-warning/10 px-3 py-2 text-sm font-semibold text-warning-text">
          <span>{t('app.your_4ff70f')}{' '}{dataName(t, pending.plan.name)} ({<bdi dir="ltr">{formatMoney(pending.priceSnapshot)}</bdi>}{t('app.is_waiting_for_payment_6f4baf')}</span>
          <Button className="ms-auto" disabled={payingId === pending.id} onClick={async () => {
            setPayingId(pending.id);
            try { router.push(await startCheckout({ membershipId: pending.id })); }
            catch (err) { setNotice(dashError(err, locale)); setPayingId(''); }
          }}>{payingId === pending.id ? t('app.opening_payment_6e8ed8') : t('app.pay_online_675039')}</Button>
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyState text={t('app.you_haven_t_had_a_fc2b79')} />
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
        title={active ? t('app.renew_your_membership_44e36b') : t('app.request_a_plan_5fc75c')}
        description={
          active
            ? t('app.the_new_period_starts_after_e40401')
            : t('app.pick_a_plan_and_we_7ea84a')
        }
        submitLabel={active ? t('app.renew_and_pay_online_d77595') : t('app.continue_to_payment_610f30')}
        pendingLabel={t('app.opening_payment_6e8ed8')}
        onClose={() => setOpen(false)}
        onSubmit={submit}
      >
        <Field label={t('app.plan_0b6cbd')}>
          <Select value={planId} onChange={(e) => setPlanId(e.target.value)} required>
            <option value="">{t('app.choose_a_plan_c9504e')}</option>
            {planOptions.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {dataName(t, plan.name)} — {plan.durationDays} {' '}{t('app.days_259ac4')}{' '}{isolate(formatMoney(plan.price))}
              </option>
            ))}
          </Select>
        </Field>
        {chosen && (
          <p className="rounded-lg bg-background px-3 py-2 text-sm text-muted">
            {dataName(t, chosen.name)} {' '}{t('app.for_d55669')}{' '}{chosen.durationDays} {' '}{t('app.days_comes_to_6a6b78')}{' '}
            <strong className="text-foreground"><bdi dir="ltr">{formatMoney(chosen.price)}</bdi></strong>{t('app.next_step_is_the_payment_349daa')}</p>
        )}
      </FormDialog>
    </section>
  );
}
