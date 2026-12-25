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

const POLICY =
  'Cancellation policy: cancel more than 12 hours before your session and the session goes back to your package. Cancel within 12 hours and it counts as used.';

function hoursUntil(startAt: string) {
  return (new Date(startAt).getTime() - Date.now()) / 3_600_000;
}

export default function MemberPtPage() {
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
  const bookable = rows.filter(
    (r) => r.status === 'ACTIVE' && new Date(r.endsAt) > new Date() && r.remainingSessions > 0,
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
    if (!trainerId) throw new Error('Pick a coach first.');
    if (!packageId) throw new Error('Pick a package first.');
    const res = await api<any>('/api/v1/member/pt/request', {
      method: 'POST',
      body: JSON.stringify({ trainerId, packageId }),
    });
    const ptEnrollmentId = res.data?.id ?? res.id;
    if (ptEnrollmentId) { router.push(await startCheckout({ ptEnrollmentId })); return; }
    setNotice('Package requested. Pay for it from this page and your sessions will be ready to book.');
    await reloadAll();
  }

  function openBook(enrollment?: any) {
    setNotice('');
    setEnrollmentId(enrollment?.id ?? bookable[0]?.id ?? '');
    setBookAt('');
    setBookOpen(true);
  }

  async function submitBook() {
    if (!enrollmentId) throw new Error('Pick the package you want to book from.');
    if (!bookAt) throw new Error('Pick one of the available times.');
    if (new Date(bookAt) <= new Date()) throw new Error('That time has already passed. Pick a time ahead.');
    await api('/api/v1/member/pt/sessions', {
      method: 'POST',
      body: JSON.stringify({ enrollmentId, startAt: new Date(bookAt).toISOString() }),
    });
    setNotice(`Session booked for ${formatDateTime(bookAt)}. See you there.`);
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
        ? 'Session cancelled. Because it was within 12 hours, it counts as used.'
        : 'Session cancelled and put back on your package.',
    );
    setCancelTarget(null);
    await reloadAll();
  }

  async function submitReschedule() {
    if (!rescheduleTarget) return;
    if (!rescheduleAt) throw new Error('Pick one of the available times.');
    if (new Date(rescheduleAt) <= new Date()) throw new Error('That time has already passed. Pick a time ahead.');
    await api(`/api/v1/member/pt/sessions/${rescheduleTarget.id}/reschedule`, {
      method: 'POST',
      body: JSON.stringify({ startAt: new Date(rescheduleAt).toISOString() }),
    });
    setNotice(`Session moved to ${formatDateTime(rescheduleAt)}.`);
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
          <p className="font-semibold">{session.trainer.user.name}</p>
          <p className="text-sm text-muted">{formatDateTime(session.startAt)}</p>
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
                Reschedule
              </SmallButton>
              <SmallButton
                variant="destructive"
                onClick={() => {
                  setNotice('');
                  setCancelReason('');
                  setCancelTarget(session);
                }}
              >
                Cancel
              </SmallButton>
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
          <h1 className="text-2xl font-extrabold">My personal training</h1>
          <p className="text-muted">Your packages, remaining sessions and upcoming bookings.</p>
        </div>
        <div className="ms-auto flex flex-wrap gap-2">
          <Button variant="outline" onClick={openRequest} disabled={trainerOptions.length === 0}>
            Request a package
          </Button>
          <Button onClick={() => openBook()} disabled={bookable.length === 0}>
            Book a session
          </Button>
        </div>
      </div>

      <Notice>{notice}</Notice>

      {rows.length === 0 ? (
        <EmptyState text="No PT package yet. Request one with a coach to get started." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {rows.map((row) => (
            <Card key={row.id} className="grid gap-2 p-4">
              <div className="flex items-start gap-3">
                <div>
                  <h2 className="font-bold">{row.trainer.user.name}</h2>
                  <p className="text-sm text-muted">{row.package.name}</p>
                </div>
                <span className="ms-auto">
                  <StatusBadge status={row.status} />
                </span>
              </div>
              <p className="text-sm">
                <strong>{row.remainingSessions}</strong> of {row.purchasedSessions} sessions left ·
                valid until {formatDate(row.endsAt)}
              </p>
              {row.status === 'PENDING_PAYMENT' && (
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-sm font-semibold text-warning-text">Waiting for payment.</p>
                  <SmallButton variant="primary" onClick={async () => {
                    try { router.push(await startCheckout({ ptEnrollmentId: row.id })); }
                    catch (err) { setNotice(err instanceof Error ? err.message : 'Could not start the payment.'); }
                  }}>Pay online</SmallButton>
                </div>
              )}
              {bookable.some((b) => b.id === row.id) && (
                <div>
                  <SmallButton variant="primary" onClick={() => openBook(row)}>
                    Book a session
                  </SmallButton>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <h2 className="mb-3 mt-8 text-xl font-extrabold">Upcoming sessions</h2>
      {upcoming.length === 0 ? (
        <EmptyState text="Nothing booked yet." />
      ) : (
        <div className="grid gap-3">{upcoming.map((s) => sessionRow(s, true))}</div>
      )}
      <p className="mt-3 text-sm text-muted">{POLICY}</p>

      {past.length > 0 && (
        <>
          <h2 className="mb-3 mt-8 text-xl font-extrabold">Session history</h2>
          <div className="grid gap-3">{past.map((s) => sessionRow(s, false))}</div>
        </>
      )}

      <FormDialog
        open={requestOpen}
        title="Request a PT package"
        description="Choose your coach and how many sessions you want, then pay online."
        submitLabel="Continue to payment"
        pendingLabel="Sending…"
        onClose={() => setRequestOpen(false)}
        onSubmit={submitRequest}
      >
        <Field label="Coach">
          <Select value={trainerId} onChange={(e) => setTrainerId(e.target.value)} required>
            <option value="">Choose a coach</option>
            {trainerOptions.map((trainer) => (
              <option key={trainer.userId} value={trainer.userId}>
                {trainer.user.name}
                {trainer.specialization ? ` — ${trainer.specialization}` : ''} —{' '}
                {formatMoney(trainer.sessionPrice)} / session
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Package">
          <Select value={packageId} onChange={(e) => setPackageId(e.target.value)} required>
            <option value="">Choose a package</option>
            {packageOptions.map((pkg) => (
              <option key={pkg.id} value={pkg.id}>
                {pkg.name} — {pkg.sessionCount} sessions, valid {pkg.validityDays} days
                {Number(pkg.discountPercent) > 0 ? `, save ${Number(pkg.discountPercent)}%` : ''}
              </option>
            ))}
          </Select>
        </Field>
        {packageTotal !== null && chosenPackage && (
          <p className="rounded-lg bg-background px-3 py-2 text-sm text-muted">
            Total comes to <strong className="text-foreground">{formatMoney(packageTotal)}</strong>{' '}
            for {chosenPackage.sessionCount} sessions. The next step is the payment screen.
          </p>
        )}
      </FormDialog>

      <FormDialog
        open={bookOpen}
        title="Book a session"
        description="These are the times your coach is actually free."
        submitLabel="Book session"
        pendingLabel="Booking…"
        onClose={() => setBookOpen(false)}
        onSubmit={submitBook}
      >
        <Field label="Package">
          <Select value={enrollmentId} onChange={(e) => setEnrollmentId(e.target.value)} required>
            <option value="">Choose a package</option>
            {bookable.map((row) => (
              <option key={row.id} value={row.id}>
                {row.trainer.user.name} — {row.package.name} ({row.remainingSessions} left)
              </option>
            ))}
          </Select>
        </Field>
        {chosenEnrollment && (
          <p className="text-sm text-muted">{chosenEnrollment.remainingSessions} sessions left, package valid until {formatDate(chosenEnrollment.endsAt)}.</p>
        )}
        <SlotPicker trainerId={chosenEnrollment?.trainerId ?? chosenEnrollment?.trainer?.userId ?? chosenEnrollment?.trainer?.id ?? ''} value={bookAt} onChange={setBookAt} />
        <p className="rounded-lg bg-background px-3 py-2 text-sm text-muted">{POLICY}</p>
      </FormDialog>

      <FormDialog
        open={cancelTarget !== null}
        title="Cancel this session?"
        description={
          cancelTarget
            ? `${cancelTarget.trainer.user.name} · ${formatDateTime(cancelTarget.startAt)}`
            : undefined
        }
        submitLabel="Cancel session"
        pendingLabel="Cancelling…"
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
              ? 'Heads up: this session starts in less than 12 hours, so cancelling now counts it as used and it won’t go back to your package.'
              : 'You’re cancelling more than 12 hours ahead, so this session goes back to your package.'}
          </p>
        )}
        <Field label="Reason (optional)">
          <Textarea
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Anything your coach should know?"
          />
        </Field>
      </FormDialog>

      <FormDialog
        open={rescheduleTarget !== null}
        title="Reschedule session"
        description={
          rescheduleTarget
            ? `Currently ${formatDateTime(rescheduleTarget.startAt)} with ${rescheduleTarget.trainer.user.name}.`
            : undefined
        }
        submitLabel="Move session"
        pendingLabel="Moving…"
        onClose={() => setRescheduleTarget(null)}
        onSubmit={submitReschedule}
      >
        <SlotPicker trainerId={rescheduleTarget?.trainerId ?? rescheduleTarget?.trainer?.userId ?? rescheduleTarget?.trainer?.id ?? ''} value={rescheduleAt} onChange={setRescheduleAt} />
        {rescheduleTarget && hoursUntil(rescheduleTarget.startAt) <= 12 ? (
          <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm font-semibold text-danger-text">
            Heads up: the current session starts in less than 12 hours, so moving it counts the
            original session as used, and the new booking uses another session from your package.
          </p>
        ) : (
          <p className="rounded-lg bg-background px-3 py-2 text-sm text-muted">{POLICY}</p>
        )}
      </FormDialog>
    </section>
  );
}
