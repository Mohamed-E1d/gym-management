'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import { classTrainerName, classWhen } from '@/components/public-sections';
import { Notice, RowActions, SmallButton } from '@/components/crud';
import { Card } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/badge';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { useLocale } from '@/lib/i18n';
import { dataName, errorText } from '@/components/display';

function myStatus(c: any): string | null {
  return c.myBookingStatus ?? c.bookingStatus ?? c.myStatus
    ?? (c.isBooked || c.booked ? 'BOOKED' : c.isWaitlisted || c.waitlisted ? 'WAITLISTED' : null);
}

export default function MemberClassesPage() {
  const { locale, t } = useLocale();
  const classes = useApi<{ data: any[] }>('/api/v1/member/classes');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  async function act(c: any, action: 'book' | 'cancel') {
    setBusyId(c.id); setNotice(''); setError('');
    try {
      const res = await api<any>(`/api/v1/member/classes/${c.id}/${action}`, { method: 'POST', body: '{}' });
      const status = res.data?.status ?? res.status;
      setNotice(action === 'cancel'
        ? t('app.your_spot_in_is_cancelled_8b38e2', { v0: dataName(t, c.name) })
        : status === 'WAITLISTED'
          ? t('app.is_full_so_you_re_474e0d', { v0: dataName(t, c.name) })
          : t('app.you_re_booked_into_see_380193', { v0: dataName(t, c.name) }));
      await classes.reload();
    } catch (err) { setError(err instanceof Error ? err.message : t('app.something_went_wrong_7c7efe')); }
    finally { setBusyId(''); }
  }

  return (
    <section>
      <div className="mb-5">
        <h1 className="text-2xl font-extrabold">{t('app.group_classes_10b892')}</h1>
        <p className="text-muted">{t('app.book_your_spot_ahead_classes_15cb39')}</p>
      </div>
      <Notice>{notice}</Notice>
      {error && <p role="alert" className="mb-4 rounded-lg bg-danger/10 px-3 py-2 text-sm font-semibold text-danger-text">{errorText(t, locale, error)}</p>}
      {classes.loading ? <LoadingState />
        : classes.error ? <ErrorState message={classes.error} onRetry={classes.reload} />
        : !classes.data?.data.length ? <EmptyState text={t('app.no_classes_on_the_schedule_51a091')} />
        : (
          <div className="grid gap-4 sm:grid-cols-2">
            {classes.data.data.map((c) => {
              const status = myStatus(c);
              const booked = c.bookedCount ?? c.enrolledCount ?? c.attendeesCount;
              const full = c.capacity != null && booked != null && booked >= c.capacity;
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
                  {c.capacity != null && <p className="text-sm text-muted">{booked ?? 0} {' '}{t('app.of_8bf885')}{' '}{c.capacity} {' '}{t('app.spots_taken_55c5f8')}{full ? ` ${t('app.full_9af66d')}` : ''}</p>}
                  {c.description && <p className="text-sm text-muted">{c.description}</p>}
                  <RowActions>
                    {status ? (
                      <SmallButton variant="destructive" disabled={busyId === c.id} onClick={() => void act(c, 'cancel')}>
                        {busyId === c.id ? t('app.cancelling_9bdc91') : status === 'WAITLISTED' ? t('app.leave_waitlist_b3f859') : t('app.cancel_booking_74436a')}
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
    </section>
  );
}
