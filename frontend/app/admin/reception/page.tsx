'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
// شاشة الاستقبال: عضو + خطة + دفع في شاشة واحدة.
// بتستخدم الـAPI الحالي بتسلسل: إنشاء عضو (لو جديد) ← عضوية ← تسجيل دفعة.
// لو الدفع فشل بعد إنشاء العضوية، بنحتفظ بالعضوية ونعيد الدفع بس (من غير تكرار).
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { Field, FormDialog, Input, Select } from '@/components/crud';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/badge';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { formatDate, formatMoney } from '@/lib/format';
import { useLocale } from '@/lib/i18n';
import { dataName, enumText, isolate } from '@/components/display';
import { Banner, dashError, daysLeftText, membershipState, useTxt } from '@/components/dashboard-shared';

const METHODS = ['CASH', 'CARD_POS', 'INSTAPAY', 'BANK_TRANSFER'];

export default function ReceptionPage() {
  const { locale, t } = useLocale();
  const x = useTxt();
  const plans = useApi<{ data: any[] }>('/api/v1/admin/membership-plans');
  const activePlans = (plans.data?.data ?? []).filter((p) => p.isActive);

  const [mode, setMode] = useState<'existing' | 'new'>('existing');
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const [member, setMember] = useState<any | null>(null);
  const [newForm, setNewForm] = useState({ name: '', email: '', phone: '', password: '' });

  const [planId, setPlanId] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('CASH');
  const [installments, setInstallments] = useState('1');

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<any | null>(null);
  // عضوية اتعملت والدفع لسه: إعادة المحاولة تدفع بس
  const [pendingMembership, setPendingMembership] = useState<any | null>(null);
  const idempotencyKey = useRef('');

  const plan = activePlans.find((p) => p.id === planId);
  const memberName = mode === 'new' ? newForm.name.trim() : member?.name ?? '';

  useEffect(() => {
    if (mode !== 'existing' || search.trim().length < 2) { setResults([]); return; }
    const id = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await api<any>(`/api/v1/admin/members?q=${encodeURIComponent(search.trim())}&pageSize=10`);
        setResults(res.data ?? []);
      } catch { setResults([]); }
      finally { setSearching(false); }
    }, 350);
    return () => clearTimeout(id);
  }, [search, mode]);

  function choosePlan(id: string) {
    setPlanId(id);
    const chosen = activePlans.find((p) => p.id === id);
    if (chosen) {
      const count = Math.max(1, Number(installments) || 1);
      setAmount(String(Math.round((Number(chosen.price) / count) * 100) / 100));
    }
  }

  function validate(): string | null {
    if (mode === 'existing' && !member) return x('اختار العضو الأول من نتائج البحث.', 'Pick the member from the search results first.');
    if (mode === 'new') {
      if (newForm.name.trim().length < 2) return x('اكتب اسم العضو.', 'Enter the member name.');
      if (!/^\S+@\S+\.\S+$/.test(newForm.email.trim())) return x('اكتب إيميل صح للعضو الجديد.', 'Enter a valid email for the new member.');
      if (newForm.password.length < 8) return x('كلمة سر العضو الجديد لازم ٨ حروف على الأقل.', 'The new member password must be at least 8 characters.');
    }
    if (!planId) return x('اختار الخطة.', 'Choose a plan.');
    if (!(Number(amount) > 0)) return x('اكتب مبلغ الدفع (أكبر من صفر).', 'Enter the payment amount (more than zero).');
    return null;
  }

  async function submit() {
    setError('');
    setDone(null);
    let membership = pendingMembership;
    let createdMember = member;
    try {
      if (!membership) {
        if (mode === 'new') {
          const res = await api<any>('/api/v1/admin/members', {
            method: 'POST',
            body: JSON.stringify({
              name: newForm.name.trim(),
              email: newForm.email.trim(),
              password: newForm.password,
              ...(newForm.phone.trim() ? { phone: newForm.phone.trim() } : {}),
            }),
          });
          createdMember = res.data;
        }
        const res = await api<any>('/api/v1/admin/memberships', {
          method: 'POST',
          body: JSON.stringify({
            memberId: createdMember.id,
            planId,
            installmentCount: Math.max(1, Number(installments) || 1),
          }),
        });
        membership = res.data;
        setPendingMembership(membership);
        idempotencyKey.current = crypto.randomUUID();
      }
      const pay = await api<any>('/api/v1/admin/payments', {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey.current || crypto.randomUUID() },
        body: JSON.stringify({ membershipId: membership.id, amount: Number(amount), method }),
      });
      setDone({
        memberName: createdMember?.name ?? memberName,
        planName: membership.plan?.name ?? plan?.name,
        startDate: membership.startDate,
        endDate: membership.endDate,
        amount: pay.data.amount,
        method: pay.data.method,
        receiptNumber: pay.data.receiptNumber,
        fullPrice: membership.priceSnapshot,
      });
      setPendingMembership(null);
      setMember(null);
      setSearch('');
      setNewForm({ name: '', email: '', phone: '', password: '' });
      setPlanId('');
      setAmount('');
      setInstallments('1');
    } catch (err) {
      setError(
        pendingMembership || membership
          ? `${x('العضوية اتعملت ولسه مستنية الدفع — ما اتسجلش دفع. صحّح المشكلة واضغط تأكيد تاني وهنسجّل الدفع بس من غير ما نعمل عضوية جديدة.', 'The membership was created and is awaiting payment — no payment recorded. Fix the issue and confirm again; we will only record the payment, not create another membership.')} (${dashError(err, locale)})`
          : dashError(err, locale),
      );
      throw err;
    }
  }

  return (
    <section>
      <div className="mb-5">
        <h1 className="text-2xl font-extrabold">{x('الاستقبال — اشتراك ودفع', 'Reception — membership & payment')}</h1>
        <p className="text-muted">
          {x('عضو وخطة ودفع في شاشة واحدة: للعضو الجديد أو تجديد عضو موجود، والإيصال بيطلع على طول.',
            'Member, plan and payment on one screen: new member or renewal, with the receipt right away.')}
        </p>
      </div>

      {done && (
        <div role="status" className="mb-5 rounded-2xl border border-success/50 bg-success/10 p-4">
          <p className="flex items-center gap-2 text-lg font-extrabold text-success-text">
            <CheckCircle2 size={22} aria-hidden />
            {x('تم ✓', 'Done ✓')} {done.memberName} — {dataName(t, done.planName)}
          </p>
          <p className="mt-1 text-sm">
            {x('الفترة', 'Period')}: <bdi dir="ltr">{formatDate(done.startDate)} – {formatDate(done.endDate)}</bdi>
            {' · '}{x('اتدفع', 'Paid')} <strong><bdi dir="ltr">{formatMoney(done.amount)}</bdi></strong> ({enumText(t, done.method)})
            {Number(done.amount) < Number(done.fullPrice)
              ? ` · ${x(`فاضل ${formatMoney(Number(done.fullPrice) - Number(done.amount))} مستحقات`, `${formatMoney(Number(done.fullPrice) - Number(done.amount))} still outstanding`)}`
              : ''}
            {' · '}{x('إيصال', 'Receipt')} <bdi dir="ltr">{done.receiptNumber}</bdi>
          </p>
          <p className="mt-2 flex flex-wrap gap-3 text-sm font-semibold">
            <Link href="/admin/attendance" className="text-primary-text underline">{x('سجّل دخوله دلوقتي', 'Check them in now')}</Link>
            <Link href="/admin/payments" className="text-primary-text underline">{x('شوف الإيصال في المدفوعات', 'See the receipt in Payments')}</Link>
          </p>
        </div>
      )}
      {error && <Banner tone="danger">{error}</Banner>}
      {pendingMembership && !done && (
        <Banner tone="warning">
          {x('فيه عضوية اتعملت ومستنية الدفع في العملية دي — التأكيد الجاي هيسجّل الدفع بس.',
            'A membership was created in this flow and is awaiting payment — the next confirmation only records the payment.')}
        </Banner>
      )}

      <Card className="grid gap-5">
        <div>
          <div className="mb-3 flex flex-wrap gap-2" role="tablist" aria-label={x('نوع العضو', 'Member type')}>
            {([
              ['existing', x('عضو موجود (تجديد)', 'Existing member (renewal)')],
              ['new', x('عضو جديد', 'New member')],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={mode === key}
                onClick={() => { setMode(key); setPendingMembership(null); }}
                className={`min-h-11 rounded-lg px-4 text-sm font-bold ${mode === key ? 'bg-primary text-primary-foreground' : 'border border-border bg-surface hover:border-primary'}`}
              >
                {label}
              </button>
            ))}
          </div>

          {mode === 'existing' ? (
            <div className="grid gap-3">
              <Field label={x('دوّر على العضو بالاسم أو الإيميل أو الموبايل', 'Search member by name, email or phone')}>
                <Input
                  type="search"
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setMember(null); }}
                  placeholder={x('اكتب حرفين على الأقل…', 'Type at least 2 characters…')}
                />
              </Field>
              {searching && <p className="text-sm text-muted" aria-busy="true">{x('بندوّر…', 'Searching…')}</p>}
              {results.length > 0 && !member && (
                <ul className="grid gap-2">
                  {results.map((m) => (
                    <li key={m.id}>
                      <button
                        type="button"
                        className="flex min-h-11 w-full flex-wrap items-center gap-3 rounded-xl border border-border px-3 py-2 text-start hover:border-primary"
                        onClick={() => { setMember(m); setResults([]); }}
                      >
                        <span className="font-semibold">{m.name}</span>
                        <span className="text-sm text-muted"><bdi dir="ltr">{m.email}</bdi>{m.phone ? ` · ${isolate(m.phone)}` : ''}</span>
                        <span className="ms-auto flex items-center gap-2 text-xs text-muted">
                          {m.currentMembership
                            ? <>{daysLeftText(locale, m.currentMembership.endDate)} <StatusBadge status={m.currentMembership.effectiveStatus ?? m.currentMembership.status} /></>
                            : x('بدون عضوية', 'No membership')}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {search.trim().length >= 2 && !searching && results.length === 0 && !member && (
                <p className="text-sm text-muted">{x('مفيش عضو مطابق — جرّب كلمة تانية أو اعمله كعضو جديد.', 'No matching member — try another search or create them as new.')}</p>
              )}
              {member && (
                <p className="rounded-lg bg-background px-3 py-2 text-sm font-semibold">
                  {x('العضو', 'Member')}: {member.name} · <bdi dir="ltr">{member.email}</bdi>
                  {member.status === 'SUSPENDED' && (
                    <span className="text-danger-text"> — {x('الحساب موقوف! فعّله من صفحة الأعضاء قبل ما يدخل.', 'account suspended! Reactivate from Members before entry.')}</span>
                  )}
                  {member.currentMembership && membershipState(member.currentMembership) !== 'none' && (
                    <span className="text-muted"> · {x('عضويته الحالية', 'Current membership')}: {daysLeftText(locale, member.currentMembership.endDate)} ({formatDate(member.currentMembership.endDate)})</span>
                  )}
                </p>
              )}
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('app.full_name_f11b36')}>
                <Input required minLength={2} autoComplete="name" value={newForm.name}
                  onChange={(e) => setNewForm({ ...newForm, name: e.target.value })} />
              </Field>
              <Field label={t('app.email_ce8ae9')}>
                <Input required type="email" dir="ltr" className="text-start" autoComplete="email" placeholder="name@example.com"
                  value={newForm.email} onChange={(e) => setNewForm({ ...newForm, email: e.target.value })} />
              </Field>
              <Field label={t('app.phone_optional_02c934')}>
                <Input type="tel" dir="ltr" className="text-start" autoComplete="tel" placeholder="01xxxxxxxxx"
                  value={newForm.phone} onChange={(e) => setNewForm({ ...newForm, phone: e.target.value })} />
              </Field>
              <Field label={t('app.password_dc647e')} hint={t('app.at_least_8_characters_give_a4e49a')}>
                <Input required type="password" minLength={8} autoComplete="new-password"
                  value={newForm.password} onChange={(e) => setNewForm({ ...newForm, password: e.target.value })} />
              </Field>
            </div>
          )}
        </div>

        <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
          <Field label={t('app.plan_0b6cbd')}>
            <Select required value={planId} onChange={(e) => choosePlan(e.target.value)}>
              <option value="">{t('app.choose_a_plan_74274c')}</option>
              {activePlans.map((p) => (
                <option key={p.id} value={p.id}>
                  {dataName(t, p.name)} — {isolate(formatMoney(p.price))} / {p.durationDays} {t('app.days_44fdec')}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('app.installments_ba5376')}>
            <Select
              value={installments}
              onChange={(e) => {
                setInstallments(e.target.value);
                if (plan) setAmount(String(Math.round((Number(plan.price) / Math.max(1, Number(e.target.value) || 1)) * 100) / 100));
              }}
            >
              <option value="1">{t('app.paid_in_full_e56235')}</option>
              <option value="2">{t('app.n_2_installments_7bd414')}</option>
              <option value="3">{t('app.n_3_installments_dbd370')}</option>
              <option value="4">{t('app.n_4_installments_4147ef')}</option>
              <option value="6">{t('app.n_6_installments_40c5ac')}</option>
              <option value="12">{t('app.n_12_installments_9ed230')}</option>
            </Select>
          </Field>
          <Field
            label={x('المبلغ المدفوع دلوقتي (EGP)', 'Amount paid now (EGP)')}
            hint={plan ? x(`سعر الخطة ${formatMoney(plan.price)}${Number(installments) > 1 ? ` — القسط الأول حوالي ${formatMoney(Number(plan.price) / Number(installments))} والباقي مستحقات` : ''}`,
              `Plan price ${formatMoney(plan.price)}${Number(installments) > 1 ? ` — first installment about ${formatMoney(Number(plan.price) / Number(installments))}, rest outstanding` : ''}`) : undefined}
          >
            <Input type="number" min={0} step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" />
          </Field>
          <Field label={t('app.method_4c3880')}>
            <Select value={method} onChange={(e) => setMethod(e.target.value)}>
              {METHODS.map((m) => <option key={m} value={m}>{enumText(t, m)}</option>)}
            </Select>
          </Field>
        </div>

        {plan && (
          <p className="rounded-lg bg-background px-3 py-2 text-sm">
            {memberName ? <><strong>{memberName}</strong> · </> : null}
            {dataName(t, plan.name)} {plan.durationDays} {t('app.days_44fdec')} — {x('هيدفع دلوقتي', 'pays now')}{' '}
            <strong><bdi dir="ltr">{formatMoney(Number(amount) || 0)}</bdi></strong> ({enumText(t, method)})
            {member?.currentMembership && membershipState(member.currentMembership) === 'active'
              ? x('، والفترة الجديدة هتبدأ بعد عضويته الحالية ما تخلص.', ', and the new period starts after the current membership ends.')
              : x('، والعضوية هتتفعل بعد الدفع.', ', and the membership activates after payment.')}
          </p>
        )}

        <div>
          <Button
            onClick={() => {
              const invalid = validate();
              if (invalid) { setError(invalid); return; }
              setError('');
              setConfirmOpen(true);
            }}
          >
            {x('راجع وأكّد الاشتراك والدفع', 'Review and confirm membership & payment')}
          </Button>
        </div>
      </Card>

      <FormDialog
        open={confirmOpen}
        title={x('تأكيد الاشتراك والدفع', 'Confirm membership & payment')}
        description={x('راجع البيانات — التأكيد هينفّذ الاشتراك وتسجيل الدفعة على طول.', 'Check the details — confirming creates the membership and records the payment right away.')}
        submitLabel={x('أكّد وسجّل الدفع', 'Confirm and record payment')}
        pendingLabel={x('بننفّذ…', 'Working…')}
        onClose={() => setConfirmOpen(false)}
        onSubmit={submit}
      >
        <dl className="grid gap-2 rounded-lg bg-background p-4 text-sm">
          <div className="flex justify-between gap-4"><dt className="text-muted">{x('العضو', 'Member')}</dt><dd className="font-semibold">{memberName}{mode === 'new' ? ` (${x('جديد', 'new')})` : ''}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-muted">{t('app.plan_0b6cbd')}</dt><dd className="font-semibold">{plan ? `${dataName(t, plan.name)} · ${plan.durationDays} ${t('app.days_44fdec')}` : '—'}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-muted">{t('app.method_4c3880')}</dt><dd>{enumText(t, method)}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-muted">{x('المدفوع دلوقتي', 'Paid now')}</dt><dd className="text-base font-extrabold tabular-nums"><bdi dir="ltr">{formatMoney(Number(amount) || 0)}</bdi></dd></div>
          {plan && Number(amount) < Number(plan.price) && (
            <p className="text-muted">
              {x(`دفع جزئي: فاضل ${formatMoney(Number(plan.price) - Number(amount))} مستحقات على العضوية.`,
                `Part payment: ${formatMoney(Number(plan.price) - Number(amount))} remains outstanding on the membership.`)}
            </p>
          )}
        </dl>
      </FormDialog>
    </section>
  );
}
