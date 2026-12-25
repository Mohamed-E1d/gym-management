'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import Link from 'next/link';
import { classTrainerName, classWhen } from '@/components/public-sections';
import { FormDialog, Notice, RowActions, SmallButton } from '@/components/crud';
import { Card } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/badge';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { useLocale } from '@/lib/i18n';
import { dataName } from '@/components/display';
import { Banner, dashError, useTxt } from '@/components/dashboard-shared';

// الباك بيرجع حالة حجز العضو في myBooking { status, position } —
// قبل كده كنا بندور على حقول تانية فالحالة ما كانتش بتظهر ولا الإلغاء بيبان.
function myBooking(c: any): { status: string; position?: number | null } | null {
  if (c.myBooking?.status) return c.myBooking;
  const status = c.myBookingStatus ?? c.bookingStatus ?? c.myStatus
    ?? (c.isBooked || c.booked ? 'BOOKED' : c.isWaitlisted || c.waitlisted ? 'WAITLISTED' : null);
  return status ? { status } : null;
}

export default function MemberClassesPage() {
  const { locale, t } = useLocale();
  const x = useTxt();
  const classes = useApi<{ data: any[] }>('/api/v1/member/classes');
  const [tab, setTab] = useState<'mine' | 'all'>('mine');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [cancelling, setCancelling] = useState<any | null>(null);

  const all = classes.data?.data ?? [];
  const mine = all.filter((c) => myBooking(c));
  const shown = tab === 'mine' ? mine : all;

  async function act(c: any, action: 'book' | 'cancel') {
    setBusyId(c.id); setNotice(''); setError('');
    try {
      const res = await api<any>(`/api/v1/member/classes/${c.id}/${action}`, { method: 'POST', body: '{}' });
      const status = res.data?.status ?? res.status;
      const position = res.data?.position;
      setNotice(action === 'cancel'
        ? t('app.your_spot_in_is_cancelled_8b38e2', { v0: dataName(t, c.name) })
        : status === 'WAITLISTED'
          ? `${t('app.is_full_so_you_re_474e0d', { v0: dataName(t, c.name) })}${position ? ` ${x(`ترتيبك في الانتظار: ${position}. لو مكان فضي هتتحجز تلقائيًا ويجيلك إشعار.`, `Your waitlist position: ${position}. If a spot opens you are booked automatically and notified.`)}` : ''}`
          : t('app.you_re_booked_into_see_380193', { v0: dataName(t, c.name) }));
      if (action === 'book') setTab('mine');
      await classes.reload();
    } catch (err) {
      setError(dashError(err, locale));
    } finally { setBusyId(''); }
  }

  return (
    <section>
      <div className="mb-5">
        <h1 className="text-2xl font-extrabold">{t('app.group_classes_10b892')}</h1>
        <p className="text-muted">{t('app.book_your_spot_ahead_classes_15cb39')}</p>
      </div>
      <Notice>{notice}</Notice>
      {error && (
        <Banner tone="danger">
          {error}{' '}
          {/عضوية|membership/i.test(error) && (
            <Link href="/member/membership" className="underline">{x('جدّد عضويتك من هنا', 'Renew your membership here')}</Link>
          )}
        </Banner>
      )}

      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label={x('الكلاسات', 'Classes')}>
        {([
          ['mine', `${x('كلاساتي', 'My classes')} (${mine.length})`],
          ['all', `${x('كل الكلاسات', 'All classes')} (${all.length})`],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`min-h-11 rounded-lg px-4 text-sm font-bold ${tab === key ? 'bg-primary text-primary-foreground' : 'border border-border bg-surface hover:border-primary'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {classes.loading ? <LoadingState />
        : classes.error ? <ErrorState message={classes.error} onRetry={classes.reload} />
        : shown.length === 0 ? (
          <div className="grid gap-3">
            <EmptyState text={tab === 'mine'
              ? x('لسه ما حجزتش أي كلاس. شوف «كل الكلاسات» واحجز مكانك.', 'You have not booked any class yet. See “All classes” and book your spot.')
              : t('app.no_classes_on_the_schedule_51a091')} />
            {tab === 'mine' && all.length > 0 && (
              <button type="button" className="mx-auto min-h-11 rounded-lg bg-primary px-5 text-sm font-bold text-primary-foreground" onClick={() => setTab('all')}>
                {x('شوف كل الكلاسات', 'See all classes')}
              </button>
            )}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {shown.map((c) => {
              const booking = myBooking(c);
              const status = booking?.status ?? null;
              const booked = c.bookedCount ?? c.enrolledCount ?? c.attendeesCount ?? 0;
              const spotsLeft = c.spotsLeft ?? (c.capacity != null ? Math.max(0, c.capacity - booked) : null);
              const full = spotsLeft !== null && spotsLeft <= 0;
              return (
                <Card key={c.id} className="grid gap-2 p-5">
                  <div className="flex items-start gap-3">
                    <div>
                      <h2 className="font-bold">{dataName(t, c.name)}</h2>
                      {classTrainerName(c) && <p className="text-sm text-muted">{t('app.with_23a58b')}{' '}{classTrainerName(c)}</p>}
                    </div>
                    {status && <span className="ms-auto"><StatusBadge status={status} /></span>}
                  </div>
                  <p className="text-sm font-semibold">{classWhen(c, locale)}</p>
                  {c.location && <p className="text-sm text-muted">{c.location}</p>}
                  {c.capacity != null && (
                    <p className="text-sm text-muted">
                      {booked} {t('app.of_8bf885')} {c.capacity} {t('app.spots_taken_55c5f8')}
                      {full
                        ? ` · ${x('مكتمل — الحجز هيبقى قائمة انتظار', 'Full — booking joins the waitlist')}`
                        : spotsLeft !== null ? ` · ${x(`فاضل ${spotsLeft} مكان`, `${spotsLeft} spots left`)}` : ''}
                      {(c.waitlistCount ?? 0) > 0 ? ` · ${x(`${c.waitlistCount} في الانتظار`, `${c.waitlistCount} waiting`)}` : ''}
                    </p>
                  )}
                  {status === 'BOOKED' && (
                    <p className="rounded-lg bg-success/10 px-3 py-2 text-sm font-semibold text-success-text">
                      {x('مكانك محجوز ✓ تعالى قبل الكلاس بشوية وسجّل دخولك عند الباب.', 'Your spot is booked ✓ Arrive a bit early and check in at the door.')}
                    </p>
                  )}
                  {status === 'WAITLISTED' && (
                    <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm font-semibold text-warning-text">
                      {x(`إنت في قائمة الانتظار${booking?.position ? ` (ترتيبك ${booking.position})` : ''}. لو حد لغى هتتحجز تلقائيًا ويجيلك إشعار.`,
                        `You are waitlisted${booking?.position ? ` (position ${booking.position})` : ''}. If someone cancels you are booked automatically and notified.`)}
                    </p>
                  )}
                  {c.description && <p className="text-sm text-muted">{c.description}</p>}
                  <RowActions>
                    {status ? (
                      <SmallButton variant="destructive" disabled={busyId === c.id} onClick={() => setCancelling(c)}>
                        {status === 'WAITLISTED' ? t('app.leave_waitlist_b3f859') : t('app.cancel_booking_74436a')}
                      </SmallButton>
                    ) : (
                      <SmallButton variant="primary" disabled={busyId === c.id} onClick={() => void act(c, 'book')}>
                        {busyId === c.id ? t('app.booking_c17cc5') : full ? t('app.join_waitlist_9b5fb8') : t('app.book_my_spot_8b0781')}
                      </SmallButton>
                    )}
                  </RowActions>
                </Card>
              );
            })}
          </div>
        )}

      <FormDialog
        open={cancelling !== null}
        title={x('تلغي حجز الكلاس؟', 'Cancel this class booking?')}
        description={cancelling
          ? `${dataName(t, cancelling.name)} · ${classWhen(cancelling, locale)} — ${myBooking(cancelling)?.status === 'WAITLISTED'
              ? x('هتطلع من قائمة الانتظار ومكانك في الترتيب هيروح.', 'You will leave the waitlist and lose your position.')
              : x('مكانك هيتفتح لعضو تاني في الانتظار.', 'Your spot will open for the next waitlisted member.')}`
          : undefined}
        submitLabel={x('أيوه، الغي الحجز', 'Yes, cancel booking')}
        pendingLabel={t('app.cancelling_9bdc91')}
        destructive
        onClose={() => setCancelling(null)}
        onSubmit={async () => { if (cancelling) await act(cancelling, 'cancel'); setCancelling(null); }}
      >
        <p className="text-sm text-muted">{x('تقدر تحجز تاني لو لسه فيه أماكن.', 'You can book again if spots remain.')}</p>
      </FormDialog>
    </section>
  );
}
