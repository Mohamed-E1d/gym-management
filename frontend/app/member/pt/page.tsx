'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import { Field, FormDialog, Input, Notice, RowActions, Select, SmallButton, Textarea } from '@/components/crud';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/badge';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { api, startCheckout } from '@/lib/api';
import { SlotPicker } from '@/components/slot-picker';
import { useRouter } from 'next/navigation';
import { useApi } from '@/lib/use-api';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';
import { useLocale } from '@/lib/i18n';
import { isolate, dataName } from '@/components/display';
import { Banner, dashError, useTxt } from '@/components/dashboard-shared';

const POLICY =
  'app.cancellation_policy_cancel_more_than_f8270c';

function hoursUntil(startAt: string) {
  return (new Date(startAt).getTime() - Date.now()) / 3_600_000;
}

export default function MemberPtPage() {
  const { locale, t } = useLocale();
  const x = useTxt();
  const router = useRouter();
  const enrollments = useApi<{ data: any[] }>('/api/v1/member/pt');
  const trainers = useApi<{ data: { trainers: any[]; packages: any[] } }>('/api/v1/member/pt/trainers');
  const sessions = useApi<{ data: any[] }>('/api/v1/member/pt/sessions');

  const [notice, setNotice] = useState('');
  const [requestOpen, setRequestOpen] = useState(false);
  const [trainerId, setTrainerId] = useState('');
  const [packageId, setPackageId] = useState('');
  const [bookOpen, setBookOpen] = useState(false);
  const [enrollmentId, setEnrollmentId] = useState('');
  const [bookAt, setBookAt] = useState('');
  const [cancelTarget, setCancelTarget] = useState<any | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [rescheduleTarget, setRescheduleTarget] = useState<any | null>(null);
  const [rescheduleAt, setRescheduleAt] = useState('');

  if (enrollments.loading || trainers.loading || sessions.loading) return <LoadingState />;
  if (enrollments.error) return <ErrorState message={enrollments.error} onRetry={enrollments.reload} />;
  if (trainers.error) return <ErrorState message={trainers.error} onRetry={trainers.reload} />;
  if (sessions.error) return <ErrorState message={sessions.error} onRetry={sessions.reload} />;

  const rows = enrollments.data?.data ?? [];
  const trainerOptions = (trainers.data?.data.trainers ?? []).filter((t) => t.acceptingClients);
  const packageOptions = trainers.data?.data.packages ?? [];
  const sessionRows = sessions.data?.data ?? [];
  const upcoming = sessionRows.filter((s) => s.status === 'BOOKED' && new Date(s.startAt) > new Date());
  const past = sessionRows.filter((s) => !upcoming.includes(s));

  // عداد الحصص: remainingSessions من الباك = المشتراة − المستخدمة، ومش بيخصم
  // الحجوزات القائمة، فكان بيبان «4 من 4» وفيه حجز. المتاح فعلًا للحجز الجديد
  // = الفاضل − المحجوز القائم. لو الباك رجّع حقول جاهزة (available/booked/used)
  // نستخدمها، وإلا نحسب المحجوز من الجلسات القادمة المرتبطة بالباقة.
  function sessionCounts(row: any): { available: number; booked: number; used: number; total: number } {
    const total = Number(row.purchasedSessions ?? 0);
    const remaining = Number(row.remainingSessions ?? 0);
    const linked = upcoming.filter(
      (s) => (s.enrollmentId ?? s.ptEnrollmentId ?? s.enrollment?.id) === row.id,
    );
    const anyLinked = upcoming.some((s) => s.enrollmentId ?? s.ptEnrollmentId ?? s.enrollment?.id);
    // جلسات من غير ربط بباقة وباقة نشطة واحدة بس: الحجوزات بتاعتها هي.
    const activeRows = rows.filter((r) => r.status === 'ACTIVE');
    const booked = Number(
      row.upcomingBooked ?? row.bookedSessions ?? row.reservedSessions
        ?? (anyLinked ? linked.length : activeRows.length === 1 && activeRows[0].id === row.id ? upcoming.length : 0),
    );
    const used = Number(row.usedSessions ?? row.consumedSessions ?? Math.max(0, total - remaining));
    const available = Number(
      row.availableSessions ?? row.bookableSessions ?? Math.max(0, remaining - booked),
    );
    return { available, booked, used, total };
  }

  const bookable = rows.filter(
    (r) => r.status === 'ACTIVE' && new Date(r.endsAt) > new Date() && sessionCounts(r).available > 0,
  );

  const chosenTrainer = trainerOptions.find((t) => t.userId === trainerId);
  const chosenPackage = packageOptions.find((p) => p.id === packageId);
  const packageTotal =
    chosenTrainer && chosenPackage
      ? Number(chosenTrainer.sessionPrice) *
        chosenPackage.sessionCount *
        (1 - Number(chosenPackage.discountPercent) / 100)
      : null;
  const chosenEnrollment = bookable.find((r) => r.id === enrollmentId);

  async function reloadAll() {
    await Promise.all([enrollments.reload(), sessions.reload()]);
  }

  function openRequest() {
    setNotice('');
    setTrainerId(trainerOptions[0]?.userId ?? '');
    setPackageId(packageOptions[0]?.id ?? '');
    setRequestOpen(true);
  }

  async function submitRequest() {
    if (!trainerId) throw new Error(t('app.pick_a_coach_first_bca226'));
    if (!packageId) throw new Error(t('app.pick_a_package_first_0e2ff1'));
    const res = await api<any>('/api/v1/member/pt/request', {
      method: 'POST',
      body: JSON.stringify({ trainerId, packageId }),
    });
    const ptEnrollmentId = res.data?.id ?? res.id;
    if (ptEnrollmentId) {
      try { router.push(await startCheckout({ ptEnrollmentId })); return; }
      catch {
        // الباقة اتعملت ومستنية الدفع — دي مش غلطة شراء، الدفع لسه ما بدأش
        setNotice(x('الباقة اتطلبت ولسه مستنية الدفع. ادفعها من زرار «ادفع أونلاين» على بطاقتها تحت، وحصصك هتتفعل بعد الدفع الكامل.',
          'Package requested and awaiting payment. Pay from the “Pay online” button on its card below; sessions activate after full payment.'));
        await reloadAll();
        return;
      }
    }
    setNotice(t('app.package_requested_pay_for_it_9e172f'));
    await reloadAll();
  }

  function openBook(enrollment?: any) {
    setNotice('');
    setEnrollmentId(enrollment?.id ?? bookable[0]?.id ?? '');
    setBookAt('');
    setBookOpen(true);
  }

  async function submitBook() {
    if (!enrollmentId) throw new Error(t('app.pick_the_package_you_want_69c682'));
    if (!bookAt) throw new Error(t('app.pick_one_of_the_available_0f3dbd'));
    if (new Date(bookAt) <= new Date()) throw new Error(t('app.that_time_has_already_passed_adb4e5'));
    try {
      await api('/api/v1/member/pt/sessions', {
        method: 'POST',
        body: JSON.stringify({ enrollmentId, startAt: new Date(bookAt).toISOString() }),
      });
    } catch (err) { throw new Error(dashError(err, locale)); }
    setNotice(t('app.session_booked_for_see_you_74ccd8', { v0: formatDateTime(bookAt) }));
    await reloadAll();
  }

  async function submitCancel() {
    if (!cancelTarget) return;
    const late = hoursUntil(cancelTarget.startAt) <= 12;
    await api(`/api/v1/member/pt/sessions/${cancelTarget.id}/cancel`, {
      method: 'POST',
      body: JSON.stringify(cancelReason.trim() ? { reason: cancelReason.trim() } : {}),
    });
    setNotice(
      late
        ? t('app.session_cancelled_because_it_was_9154f7')
        : t('app.session_cancelled_and_put_back_11cd66'),
    );
    setCancelTarget(null);
    await reloadAll();
  }

  async function submitReschedule() {
    if (!rescheduleTarget) return;
    if (!rescheduleAt) throw new Error(t('app.pick_one_of_the_available_0f3dbd'));
    if (new Date(rescheduleAt) <= new Date()) throw new Error(t('app.that_time_has_already_passed_adb4e5'));
    try {
      await api(`/api/v1/member/pt/sessions/${rescheduleTarget.id}/reschedule`, {
        method: 'POST',
        body: JSON.stringify({ startAt: new Date(rescheduleAt).toISOString() }),
      });
    } catch (err) { throw new Error(dashError(err, locale)); }
    setNotice(t('app.session_moved_to_ad95d9', { v0: formatDateTime(rescheduleAt) }));
    setRescheduleTarget(null);
    await reloadAll();
  }

  function sessionRow(session: any, withActions: boolean) {
    return (
      <div
        key={session.id}
        className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-3"
      >
        <div className="min-w-0">
          <p className="font-semibold">{session.trainer?.user?.name ?? '—'}</p>
          <p className="text-sm text-muted"><bdi dir="ltr">{formatDateTime(session.startAt)}</bdi></p>
        </div>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <StatusBadge status={session.status} />
          {withActions && (
            <RowActions>
              <SmallButton
                onClick={() => {
                  setNotice('');
                  setRescheduleAt('');
                  setRescheduleTarget(session);
                }}
              >
                {t('app.reschedule_4d71f6')}</SmallButton>
              <SmallButton
                variant="destructive"
                onClick={() => {
                  setNotice('');
                  setCancelReason('');
                  setCancelTarget(session);
                }}
              >
                {t('app.cancel_ea4788')}</SmallButton>
            </RowActions>
          )}
        </div>
      </div>
    );
  }

  return (
    <section>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">{t('app.my_personal_training_5663a9')}</h1>
          <p className="text-muted">{t('app.your_packages_remaining_sessions_and_66aa23')}</p>
        </div>
        <div className="ms-auto flex flex-wrap gap-2">
          <Button variant="outline" onClick={openRequest} disabled={trainerOptions.length === 0}>
            {t('app.request_a_package_c5af9e')}</Button>
          <Button onClick={() => openBook()} disabled={bookable.length === 0}
            title={bookable.length === 0 ? x('محتاج باقة PT شغالة ومدفوعة وفيها حصص فاضلة', 'You need an active paid PT package with sessions left') : undefined}>
            {t('app.book_a_session_c6aaeb')}</Button>
        </div>
      </div>

      <Notice>{notice}</Notice>
      {bookable.length === 0 && rows.length > 0 && (
        <Banner tone="warning">
          {rows.some((r) => r.status === 'PENDING_PAYMENT')
            ? x('عندك باقة مستنية الدفع — الحجز هيفتح بعد ما تدفعها بالكامل من بطاقتها تحت.', 'You have a package awaiting payment — booking opens after you pay it in full from its card below.')
            : rows.some((r) => r.status === 'ACTIVE' && sessionCounts(r).available <= 0)
              ? x('مفيش حصص متاحة للحجز دلوقتي (خلصت أو كلها محجوزة) — اطلب باقة جديدة أو استنى حجزك اللي جاي.', 'No sessions available to book right now (used up or all booked) — request a new package or wait for your upcoming booking.')
              : x('مفيش باقة PT شغالة دلوقتي (منتهية أو مش مفعّلة) — اطلب باقة جديدة عشان تحجز.', 'No active PT package right now (expired or not activated) — request a new package to book.')}
        </Banner>
      )}

      {rows.length === 0 ? (
        <EmptyState text={t('app.no_pt_package_yet_request_83db4c')} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {rows.map((row) => {
            const counts = sessionCounts(row);
            return (
            <Card key={row.id} className="grid gap-2 p-4">
              <div className="flex items-start gap-3">
                <div>
                  <h2 className="font-bold">{row.trainer?.user?.name ?? '—'}</h2>
                  <p className="text-sm text-muted">{dataName(t, row.package?.name)}</p>
                </div>
                <span className="ms-auto">
                  <StatusBadge status={row.status} />
                </span>
              </div>
              <p className="text-sm">
                <strong>{counts.available}</strong> {x('متاحة للحجز', 'available to book')}
                {' · '}{counts.booked} {x('محجوزة', 'booked')}
                {' · '}{counts.used} {x('مستخدمة', 'used')}
                {' '}({t('app.of_8bf885')} {counts.total})
                {' — '}{x('صالحة لحد', 'valid until')} <bdi dir="ltr">{formatDate(row.endsAt)}</bdi>
              </p>
              {row.status === 'PENDING_PAYMENT' && (
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-sm font-semibold text-warning-text">{t('app.waiting_for_payment_0098f1')}</p>
                  <SmallButton variant="primary" onClick={async () => {
                    try { router.push(await startCheckout({ ptEnrollmentId: row.id })); }
                    catch (err) { setNotice(dashError(err, locale)); }
                  }}>{t('app.pay_online_675039')}</SmallButton>
                </div>
              )}
              {bookable.some((b) => b.id === row.id) && (
                <div>
                  <SmallButton variant="primary" onClick={() => openBook(row)}>
                    {t('app.book_a_session_c6aaeb')}</SmallButton>
                </div>
              )}
            </Card>
            );
          })}
        </div>
      )}

      <h2 className="mb-3 mt-8 text-xl font-extrabold">{t('app.upcoming_sessions_efb582')}</h2>
      {upcoming.length === 0 ? (
        <EmptyState text={t('app.nothing_booked_yet_56df8b')} />
      ) : (
        <div className="grid gap-3">{upcoming.map((s) => sessionRow(s, true))}</div>
      )}
      <p className="mt-3 text-sm text-muted">{t(POLICY)}</p>

      {past.length > 0 && (
        <>
          <h2 className="mb-3 mt-8 text-xl font-extrabold">{t('app.session_history_b5edea')}</h2>
          <div className="grid gap-3">{past.map((s) => sessionRow(s, false))}</div>
        </>
      )}

      <FormDialog
        open={requestOpen}
        title={t('app.request_a_pt_package_c64ca8')}
        description={t('app.choose_your_coach_and_how_dd4e0a')}
        submitLabel={t('app.continue_to_payment_610f30')}
        pendingLabel={t('app.sending_4d01e8')}
        onClose={() => setRequestOpen(false)}
        onSubmit={submitRequest}
      >
        <Field label={t('app.coach_a8cbab')}>
          <Select value={trainerId} onChange={(e) => setTrainerId(e.target.value)} required>
            <option value="">{t('app.choose_a_coach_505964')}</option>
            {trainerOptions.map((trainer) => (
              <option key={trainer.userId} value={trainer.userId}>
                {trainer.user.name}
                {trainer.specialization ? ` — ${dataName(t, trainer.specialization)}` : ''} —{' '}
                {isolate(formatMoney(trainer.sessionPrice))} {' '}{t('app.session_303dd5')}</option>
            ))}
          </Select>
        </Field>
        <Field label={t('app.package_209802')}>
          <Select value={packageId} onChange={(e) => setPackageId(e.target.value)} required>
            <option value="">{t('app.choose_a_package_29d589')}</option>
            {packageOptions.map((pkg) => (
              <option key={pkg.id} value={pkg.id}>
                {dataName(t, pkg.name)} — {pkg.sessionCount} {' '}{t('app.sessions_valid_9ac4a0')}{' '}{pkg.validityDays} {' '}{t('app.days_44fdec')}{Number(pkg.discountPercent) > 0 ? t('app.save_b4d4ef', { v0: Number(pkg.discountPercent) }) : ''}
              </option>
            ))}
          </Select>
        </Field>
        {packageTotal !== null && chosenPackage && (
          <p className="rounded-lg bg-background px-3 py-2 text-sm text-muted">
            {t('app.total_comes_to_c14847')}{' '}<strong className="text-foreground"><bdi dir="ltr">{formatMoney(packageTotal)}</bdi></strong>{' '}
            {t('app.for_d55669')}{' '}{chosenPackage.sessionCount} {' '}{t('app.sessions_the_next_step_is_c58232')}</p>
        )}
      </FormDialog>

      <FormDialog
        open={bookOpen}
        title={t('app.book_a_session_c6aaeb')}
        description={t('app.these_are_the_times_your_5ebe23')}
        submitLabel={t('app.book_session_b0c066')}
        pendingLabel={t('app.booking_c17cc5')}
        onClose={() => setBookOpen(false)}
        onSubmit={submitBook}
      >
        <Field label={t('app.package_209802')}>
          <Select value={enrollmentId} onChange={(e) => setEnrollmentId(e.target.value)} required>
            <option value="">{t('app.choose_a_package_29d589')}</option>
            {bookable.map((row) => (
              <option key={row.id} value={row.id}>
                {row.trainer?.user?.name ?? '—'} — {dataName(t, row.package?.name)} ({sessionCounts(row).available} {x('متاحة', 'available')})</option>
            ))}
          </Select>
        </Field>
        {chosenEnrollment && (
          <p className="text-sm text-muted">{sessionCounts(chosenEnrollment).available} {x('حصة متاحة للحجز', 'sessions available to book')} ({sessionCounts(chosenEnrollment).booked} {x('محجوزة', 'booked')}){x('، والباقة صالحة لحد', ', package valid until')} <bdi dir="ltr">{formatDate(chosenEnrollment.endsAt)}</bdi>.</p>
        )}
        <SlotPicker trainerId={chosenEnrollment?.trainerId ?? chosenEnrollment?.trainer?.userId ?? chosenEnrollment?.trainer?.id ?? ''} value={bookAt} onChange={setBookAt} />
        <p className="rounded-lg bg-background px-3 py-2 text-sm text-muted">{t(POLICY)}</p>
      </FormDialog>

      <FormDialog
        open={cancelTarget !== null}
        title={t('app.cancel_this_session_0c9f9f')}
        description={
          cancelTarget
            ? `${cancelTarget.trainer?.user?.name ?? '—'} · ${formatDateTime(cancelTarget.startAt)}`
            : undefined
        }
        submitLabel={t('app.cancel_session_011899')}
        pendingLabel={t('app.cancelling_9bdc91')}
        destructive
        onClose={() => setCancelTarget(null)}
        onSubmit={submitCancel}
      >
        {cancelTarget && (
          <p
            className={`rounded-lg px-3 py-2 text-sm font-semibold ${
              hoursUntil(cancelTarget.startAt) <= 12
                ? 'bg-danger/10 text-danger-text'
                : 'bg-success/10 text-success-text'
            }`}
          >
            {hoursUntil(cancelTarget.startAt) <= 12
              ? t('app.heads_up_this_session_starts_bed987')
              : t('app.you_re_cancelling_more_than_aa13c9')}
          </p>
        )}
        <Field label={t('app.reason_optional_170556')}>
          <Textarea
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder={t('app.anything_your_coach_should_know_b41308')}
          />
        </Field>
      </FormDialog>

      <FormDialog
        open={rescheduleTarget !== null}
        title={t('app.reschedule_session_f96005')}
        description={
          rescheduleTarget
            ? t('app.currently_with_bd64bd', { v0: formatDateTime(rescheduleTarget.startAt), v1: rescheduleTarget.trainer?.user?.name ?? '—' })
            : undefined
        }
        submitLabel={t('app.move_session_ab1a46')}
        pendingLabel={t('app.moving_814483')}
        onClose={() => setRescheduleTarget(null)}
        onSubmit={submitReschedule}
      >
        <SlotPicker trainerId={rescheduleTarget?.trainerId ?? rescheduleTarget?.trainer?.userId ?? rescheduleTarget?.trainer?.id ?? ''} value={rescheduleAt} onChange={setRescheduleAt} />
        {rescheduleTarget && hoursUntil(rescheduleTarget.startAt) <= 12 ? (
          <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm font-semibold text-danger-text">
            {t('app.heads_up_the_current_session_ea7aca')}</p>
        ) : (
          <p className="rounded-lg bg-background px-3 py-2 text-sm text-muted">{t(POLICY)}</p>
        )}
      </FormDialog>
    </section>
  );
}
