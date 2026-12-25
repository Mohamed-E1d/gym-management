'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { Field, FormDialog, Input } from '@/components/crud';
import { KpiCard } from '@/components/list-page';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/badge';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { formatDate, formatMoney } from '@/lib/format';
import { useLocale } from '@/lib/i18n';
import { enumText } from '@/components/display';
import {
  Banner,
  apiListAll,
  cairoDayRange,
  dashError,
  isTodayCairo,
  useTxt,
} from '@/components/dashboard-shared';

type Revenue = { gross: string; refunds: string; net: string; outstanding: string; payments: number };
const METHODS = ['CASH', 'CARD_POS', 'INSTAPAY', 'BANK_TRANSFER'];

// تقفيل اليوم: ملخص محسوب من الـAPI الحالي + عدّ كاش يدوي وفرق.
// مفيش endpoint لحفظ التقفيل، فمش بندّعي إنه اتحفظ — الملخص للطباعة/المراجعة.
function DayClosing() {
  const { locale, t } = useLocale();
  const x = useTxt();
  const today = cairoDayRange();
  const revenue = useApi<{ data: Revenue }>(
    `/api/v1/admin/reports/revenue?from=${encodeURIComponent(today.fromIso)}&to=${encodeURIComponent(today.toIso)}`,
  );
  const [byMethod, setByMethod] = useState<Record<string, number>>({});
  const [refundsByMethodNote, setRefundsByMethodNote] = useState(0);
  const [inside, setInside] = useState(0);
  const [checkInsToday, setCheckInsToday] = useState<number | null>(null);
  const [counted, setCounted] = useState('');
  const [openingCash, setOpeningCash] = useState('0');
  const [loadError, setLoadError] = useState('');
  const [closedAt, setClosedAt] = useState('');
  // لو الباك فيه endpoint تقفيل، بنستخدم أرقامه ونحفظ فعليًا؛ لو لأ، ملخص محسوب للطباعة.
  const [server, setServer] = useState<any | null>(null);
  const [closeConfirm, setCloseConfirm] = useState(false);
  const [closeMessage, setCloseMessage] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [payments, attendance, overview] = await Promise.all([
          apiListAll('/api/v1/admin/payments'),
          api<any>('/api/v1/admin/attendance?pageSize=1'),
          api<any>('/api/v1/admin/reports/overview'),
        ]);
        if (cancelled) return;
        const sums: Record<string, number> = {};
        let refunds = 0;
        for (const p of payments.rows) {
          if (isTodayCairo(p.paidAt) && ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(p.status)) {
            sums[p.method] = (sums[p.method] ?? 0) + Number(p.amount);
          }
          for (const r of p.refunds ?? []) if (isTodayCairo(r.createdAt)) refunds += Number(r.amount);
        }
        setByMethod(sums);
        setRefundsByMethodNote(refunds);
        setInside(Array.isArray(attendance.currentlyIn) ? attendance.currentlyIn.length : 0);
        setCheckInsToday(overview.data?.todayAttendance ?? null);
        try {
          const dc = await api<any>(`/api/v1/admin/reports/day-close?date=${today.date}&openingCash=${encodeURIComponent(openingCash || '0')}`);
          if (!cancelled && dc.data) setServer(dc.data);
        } catch { if (!cancelled) setServer(null); }
      } catch (err) {
        if (!cancelled) setLoadError(dashError(err, locale));
      }
    })();
    return () => { cancelled = true; };
  }, [locale]);

  // أرقام السيرفر اتجابت بكاش أول يوم صفر، فبنضيف اللي الأدمن كتبه هنا
  const expectedCash = server ? Number(server.expectedCash ?? 0) + (Number(openingCash) || 0) : (byMethod.CASH ?? 0);
  const countedNum = counted === '' ? null : Number(counted);
  const diff = countedNum === null || Number.isNaN(countedNum) ? null : countedNum - expectedCash;
  const rev = revenue.data?.data;

  return (
    <Card className="mt-6">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="text-lg font-extrabold">{x('تقفيل اليوم', 'Day closing')}</h2>
        <span className="text-sm text-muted"><bdi dir="ltr">{formatDate(today.date)}</bdi> · {x('بتوقيت القاهرة', 'Cairo time')}</span>
        {inside > 0 && (
          <span className="rounded-full bg-warning/20 px-2.5 py-0.5 text-xs font-bold text-warning-text">
            {x(`لسه ${inside} عضو جوه — سجّل خروجهم قبل التقفيل`, `${inside} members still inside — check them out before closing`)}
          </span>
        )}
      </div>
      {loadError && <Banner tone="danger">{loadError}</Banner>}
      {revenue.loading ? <LoadingState />
        : revenue.error ? <ErrorState message={revenue.error} onRetry={revenue.reload} />
        : rev && (
          <>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <KpiCard label={x('إجمالي النهارده', "Today's gross")} value={<bdi dir="ltr">{formatMoney(server?.gross ?? rev.gross)}</bdi>} />
              <KpiCard label={x('استرجاعات', 'Refunds')} value={<bdi dir="ltr">{formatMoney(server?.refunds ?? rev.refunds)}</bdi>} />
              <KpiCard label={x('الصافي', 'Net')} value={<bdi dir="ltr">{formatMoney(server?.netRevenue ?? server?.net ?? rev.net)}</bdi>} />
              <KpiCard label={x('دخول النهارده', "Today's check-ins")} value={server?.operations?.checkIns ?? checkInsToday ?? '—'} />
            </div>
            <ul className="mt-4 grid gap-1.5 text-sm">
              {METHODS.map((m) => {
                const row = (server?.byMethod ?? []).find((r: any) => r.method === m);
                return (
                  <li key={m} className="flex justify-between gap-3">
                    <span className={m === 'CASH' ? 'font-bold' : 'text-muted'}>{enumText(t, m)}</span>
                    <span className="font-semibold tabular-nums">
                      <bdi dir="ltr">{formatMoney(row ? row.gross : (byMethod[m] ?? 0))}</bdi>
                      {row && Number(row.refunds) > 0 ? <span className="text-danger-text"> − <bdi dir="ltr">{formatMoney(row.refunds)}</bdi></span> : null}
                    </span>
                  </li>
                );
              })}
              <li className="flex justify-between gap-3 border-t border-border pt-1.5">
                <span className="text-muted">{x('استرجاعات اتسجلت النهارده (كل الطرق)', 'Refunds recorded today (all methods)')}</span>
                <span className="font-semibold tabular-nums text-danger-text"><bdi dir="ltr">− {formatMoney(refundsByMethodNote)}</bdi></span>
              </li>
            </ul>
            {server?.isClosed && (
              <Banner tone="success">
                {x(`اليوم ده اتقفل خلاص${server.closed?.closedByName ? ` بواسطة ${server.closed.closedByName}` : ''} — الأرقام اللي تحت هي لقطة التقفيل.`,
                  `This day is already closed${server.closed?.closedByName ? ` by ${server.closed.closedByName}` : ''} — figures below are the closing snapshot.`)}
              </Banner>
            )}
            {closeMessage && <Banner tone="success">{closeMessage}</Banner>}
            <div className="mt-4 grid gap-3 rounded-xl bg-background p-4 sm:grid-cols-4">
              <Field label={x('كاش أول اليوم (EGP)', 'Opening cash (EGP)')}>
                <Input type="number" min={0} step="0.01" value={openingCash} disabled={!server || server.isClosed}
                  onChange={(e) => setOpeningCash(e.target.value)} placeholder="0.00" />
              </Field>
              <div>
                <p className="text-sm font-semibold text-muted">{x('الكاش المتوقع في الدرج', 'Expected cash in drawer')}</p>
                <p className="text-2xl font-extrabold tabular-nums"><bdi dir="ltr">{formatMoney(expectedCash)}</bdi></p>
              </div>
              <Field label={x('الكاش المعدود فعليًا (EGP)', 'Cash actually counted (EGP)')}>
                <Input type="number" min={0} step="0.01" value={counted} onChange={(e) => setCounted(e.target.value)} placeholder="0.00" />
              </Field>
              <div>
                <p className="text-sm font-semibold text-muted">{x('الفرق', 'Difference')}</p>
                <p className={`text-2xl font-extrabold tabular-nums ${diff === null ? '' : diff === 0 ? 'text-success-text' : 'text-danger-text'}`}>
                  {diff === null ? '—' : <bdi dir="ltr">{diff > 0 ? '+' : ''}{formatMoney(diff)}</bdi>}
                </p>
                {diff !== null && diff !== 0 && (
                  <p className="text-xs font-semibold text-danger-text">
                    {diff < 0
                      ? x('ناقص عن المتوقع — راجع إيصالات الكاش والاسترجاعات.', 'Short vs expected — review cash receipts and refunds.')
                      : x('زايد عن المتوقع — راجع لو فيه دفعة كاش ما اتسجلتش.', 'Over expected — check for an unrecorded cash payment.')}
                  </p>
                )}
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button
                onClick={() => {
                  setClosedAt(new Date().toLocaleTimeString(locale === 'ar' ? 'ar-EG' : 'en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' }));
                  window.print();
                }}
              >
                {x('اطبع ملخص التقفيل', 'Print closing summary')}
              </Button>
              {server && !server.isClosed && (
                <Button variant="outline" onClick={() => setCloseConfirm(true)}>
                  {x('اقفل اليوم واحفظ التقفيل', 'Close day and save')}
                </Button>
              )}
              <p className="text-xs text-muted">
                {server
                  ? x('أرقام التقفيل من السيرفر بتوقيت القاهرة، والاسترجاع بيتحسب يوم خروجه. الحفظ بيتم مرة واحدة بس لليوم.',
                      'Closing figures come from the server in Cairo time; refunds count on the day they went out. A day can be closed only once.')
                  : closedAt
                    ? x(`اتطبع الملخص الساعة ${closedAt}. ملحوظة: التقفيل مش بيتحفظ في النظام لسه (مفيش endpoint) — الورقة دي هي السجل.`,
                        `Summary printed at ${closedAt}. Note: closing is not saved in the system yet (no endpoint) — this printout is the record.`)
                    : x('ملحوظة: التقفيل مش بيتحفظ في النظام لسه (مفيش endpoint لحفظه) — اطبع الملخص وخليه سجل اليوم.',
                        'Note: closing is not saved in the system yet (no endpoint) — print the summary as the day record.')}
              </p>
            </div>
          </>
        )}
      <FormDialog
        open={closeConfirm}
        title={x('تأكيد تقفيل اليوم', 'Confirm day closing')}
        description={x(`هيتحفظ تقفيل ${formatDate(today.date)} مرة واحدة ومش هيتعدل بعد كده. الكاش المتوقع ${formatMoney(expectedCash)}${countedNum !== null ? `، والمعدود ${formatMoney(countedNum)}، والفرق ${formatMoney(diff ?? 0)}` : '، من غير عدّ كاش'}.`,
          `Closing for ${formatDate(today.date)} is saved once and cannot be edited. Expected cash ${formatMoney(expectedCash)}${countedNum !== null ? `, counted ${formatMoney(countedNum)}, difference ${formatMoney(diff ?? 0)}` : ', without a cash count'}.`)}
        submitLabel={x('أيوه، اقفل اليوم', 'Yes, close the day')}
        pendingLabel={x('بنقفل…', 'Closing…')}
        onClose={() => setCloseConfirm(false)}
        onSubmit={async () => {
          try {
            const res = await api<any>('/api/v1/admin/reports/day-close', {
              method: 'POST',
              body: JSON.stringify({
                date: today.date,
                openingCash: Number(openingCash) || 0,
                ...(countedNum !== null ? { countedCash: countedNum } : {}),
              }),
            });
            setServer(res.data);
            setCloseMessage(x(`اتقفل اليوم واتحفظ ✓ الصافي ${formatMoney(res.data.netRevenue ?? res.data.net)}، والكاش المتوقع ${formatMoney(res.data.expectedCash)}${res.data.cashDifference != null ? `، وفرق العدّ ${formatMoney(res.data.cashDifference)}` : ''}.`,
              `Day closed and saved ✓ Net ${formatMoney(res.data.netRevenue ?? res.data.net)}, expected cash ${formatMoney(res.data.expectedCash)}${res.data.cashDifference != null ? `, count difference ${formatMoney(res.data.cashDifference)}` : ''}.`));
            setCloseConfirm(false);
          } catch (err) { throw new Error(dashError(err, locale)); }
        }}
      >
        <p className="text-sm text-muted">
          {inside > 0
            ? x(`تنبيه: لسه ${inside} عضو جوه الجيم. التقفيل مش هيسجّل خروجهم.`, `Heads up: ${inside} members are still inside. Closing will not check them out.`)
            : x('مفيش حد جوه دلوقتي.', 'Nobody is inside right now.')}
        </p>
      </FormDialog>
    </Card>
  );
}

function AreaReports() {
  const { t } = useLocale();
  const x = useTxt();
  const memberships = useApi<{ data: any }>('/api/v1/admin/reports/memberships');
  const attendance = useApi<{ data: any }>('/api/v1/admin/reports/attendance');
  const pt = useApi<{ data: any }>('/api/v1/admin/reports/pt');
  const trainers = useApi<{ data: any }>('/api/v1/admin/reports/trainers');

  return (
    <div className="mt-6 grid gap-4 md:grid-cols-2">
      <Card>
        <h2 className="mb-3 font-bold">{x('العضويات بالحالة', 'Memberships by status')}</h2>
        {memberships.loading ? <LoadingState />
          : memberships.error ? <ErrorState message={memberships.error} onRetry={memberships.reload} />
          : (
            <ul className="grid gap-2 text-sm">
              {(memberships.data?.data?.byStatus ?? []).map((row: any) => (
                <li key={row.status} className="flex items-center justify-between gap-3">
                  <StatusBadge status={row.status} />
                  <span className="font-extrabold tabular-nums">{row._count}</span>
                </li>
              ))}
            </ul>
          )}
      </Card>
      <Card>
        <h2 className="mb-3 font-bold">{x('الحضور', 'Attendance')}</h2>
        {attendance.loading ? <LoadingState />
          : attendance.error ? <ErrorState message={attendance.error} onRetry={attendance.reload} />
          : (
            <ul className="grid gap-2 text-sm">
              <li className="flex justify-between"><span className="text-muted">{x('إجمالي مرات الدخول', 'Total check-ins')}</span><strong className="tabular-nums">{attendance.data?.data?.total ?? '—'}</strong></li>
              <li className="flex justify-between"><span className="text-muted">{x('جوه دلوقتي', 'Inside now')}</span><strong className="tabular-nums">{attendance.data?.data?.currentlyIn ?? '—'}</strong></li>
            </ul>
          )}
      </Card>
      <Card>
        <h2 className="mb-3 font-bold">{x('التدريب الخاص PT', 'Personal training')}</h2>
        {pt.loading ? <LoadingState />
          : pt.error ? <ErrorState message={pt.error} onRetry={pt.reload} />
          : (
            <ul className="grid gap-2 text-sm">
              <li className="flex justify-between"><span className="text-muted">{x('باقات شغالة', 'Active packages')}</span><strong className="tabular-nums">{pt.data?.data?.activeEnrollments ?? '—'}</strong></li>
              {(pt.data?.data?.sessionsByStatus ?? []).map((row: any) => (
                <li key={row.status} className="flex items-center justify-between gap-3">
                  <StatusBadge status={row.status} />
                  <span className="font-extrabold tabular-nums">{row._count}</span>
                </li>
              ))}
            </ul>
          )}
      </Card>
      <Card>
        <h2 className="mb-3 font-bold">{x('المدربين — عمولات مستنية', 'Trainers — pending commissions')}</h2>
        {trainers.loading ? <LoadingState />
          : trainers.error ? <ErrorState message={trainers.error} onRetry={trainers.reload} />
          : (
            <ul className="grid gap-2 text-sm">
              {(trainers.data?.data?.trainers ?? []).map((row: any) => {
                const pending = (row.commissions ?? []).reduce((s: number, c: any) => s + Number(c.amount), 0);
                return (
                  <li key={row.userId} className="flex flex-wrap justify-between gap-3">
                    <span className="font-semibold">{row.user?.name ?? '—'}
                      <span className="block text-xs font-normal text-muted">
                        {row._count?.ptSessions ?? 0} {x('حصة', 'sessions')} · {row._count?.ptEnrollments ?? 0} {x('باقة', 'packages')}
                      </span>
                    </span>
                    <span className="font-extrabold tabular-nums"><bdi dir="ltr">{formatMoney(pending)}</bdi></span>
                  </li>
                );
              })}
            </ul>
          )}
      </Card>
    </div>
  );
}

export default function ReportsPage() {
  const { t } = useLocale();
  const x = useTxt();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [period, setPeriod] = useState<{ from: string; to: string } | null>(null);
  const [periodError, setPeriodError] = useState('');

  const query = period
    ? `?${new URLSearchParams({
        ...(period.from ? { from: new Date(`${period.from}T00:00:00`).toISOString() } : {}),
        ...(period.to ? { to: new Date(`${period.to}T23:59:59`).toISOString() } : {}),
      }).toString()}`
    : '';
  const { data, error, loading, reload } = useApi<{ data: Revenue }>(
    `/api/v1/admin/reports/revenue${query}`,
  );

  function applyPeriod() {
    setPeriodError('');
    if (!from && !to) { setPeriodError(t('app.pick_at_least_a_start_d42df5')); return; }
    if (from && to && from > to) { setPeriodError(t('app.the_start_date_is_after_de8504')); return; }
    setPeriod({ from, to });
  }
  function preset(daysBack: number) {
    const end = cairoDayRange(0).date;
    const start = cairoDayRange(-daysBack).date;
    setFrom(start);
    setTo(end);
    setPeriodError('');
    setPeriod({ from: start, to: end });
  }
  function clearPeriod() {
    setFrom(''); setTo(''); setPeriodError(''); setPeriod(null);
  }

  const periodLabel = period
    ? t('app.showing_f52b01', { v0: period.from ? t('app.from_de69e5', { v0: formatDate(period.from) }) : t('app.from_the_beginning_2b3818'), v1: period.to ? ` ${t('app.to_c6b253', { v0: formatDate(period.to) })}` : ` ${t('app.up_to_today_896587')}` })
    : t('app.showing_everything_so_far_pick_86b08b');

  return (
    <section>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">{t('app.reports_c91c7b')}</h1>
          <p className="text-muted">{periodLabel}</p>
        </div>
        <a href="/api/v1/admin/reports/export.csv" className="ms-auto" title={x('التصدير الحالي بيطلع كل المدفوعات من غير فلتر الفترة', 'Current export includes all payments without the period filter')}>
          <Button variant="outline">{t('app.export_payments_csv_870506')}</Button>
        </a>
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        {([
          [0, x('النهارده', 'Today')],
          [6, x('آخر ٧ أيام', 'Last 7 days')],
          [29, x('آخر ٣٠ يوم', 'Last 30 days')],
        ] as const).map(([days, label]) => (
          <button key={label} type="button" onClick={() => preset(days)}
            className="min-h-11 rounded-lg border border-border bg-surface px-4 text-sm font-bold hover:border-primary">
            {label}
          </button>
        ))}
        {period && (
          <button type="button" onClick={clearPeriod}
            className="min-h-11 rounded-lg border border-border bg-surface px-4 text-sm font-bold hover:border-primary">
            {x('كل الفترة', 'All time')}
          </button>
        )}
      </div>

      <div className="mb-5 flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-surface p-4">
        <div className="min-w-40 flex-1">
          <Field label={t('app.from_5da618')}>
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
        </div>
        <div className="min-w-40 flex-1">
          <Field label={t('app.to_e12167')}>
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
        </div>
        <Button onClick={applyPeriod}>{t('app.apply_9639e3')}</Button>
        {period && <Button variant="outline" onClick={clearPeriod}>{t('app.clear_dc30bc')}</Button>}
      </div>
      {periodError && (
        <p role="alert" className="mb-4 rounded-lg bg-danger/10 px-3 py-2 text-sm font-semibold text-danger-text">{periodError}</p>
      )}

      {loading ? <LoadingState />
        : error ? <ErrorState message={error} onRetry={reload} />
        : !data ? <EmptyState />
        : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <KpiCard label={t('app.gross_revenue_b0ea4a')} value={<bdi dir="ltr">{formatMoney(data.data.gross)}</bdi>} />
              <KpiCard label={t('app.refunds_53beb2')} value={<bdi dir="ltr">{formatMoney(data.data.refunds)}</bdi>} />
              <KpiCard label={t('app.net_revenue_fcff0c')} value={<bdi dir="ltr">{formatMoney(data.data.net)}</bdi>} />
              <KpiCard label={t('app.outstanding_a860ed')} value={<bdi dir="ltr">{formatMoney(data.data.outstanding)}</bdi>} />
            </div>
            <p className="mt-4 text-sm text-muted">
              {t('app.based_on_3e61af')}{' '}{data.data.payments} {data.data.payments === 1 ? t('app.payment_f83c2a') : t('app.payments_84d5ea')} {' '}{t('app.in_this_period_outstanding_is_cf53a2')}
            </p>
          </>
        )}

      <DayClosing />
      <AreaReports />
    </section>
  );
}
