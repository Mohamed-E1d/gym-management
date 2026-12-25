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

function myStatus(c: any): string | null {
  return c.myBookingStatus ?? c.bookingStatus ?? c.myStatus
    ?? (c.isBooked || c.booked ? 'BOOKED' : c.isWaitlisted || c.waitlisted ? 'WAITLISTED' : null);
}

export default function MemberClassesPage() {
  const { locale } = useLocale();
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
        ? `Your spot in ${c.name} is cancelled.`
        : status === 'WAITLISTED'
          ? `${c.name} is full, so you're on the waitlist. We'll let you know if a spot opens.`
          : `You're booked into ${c.name}. See you there.`);
      await classes.reload();
    } catch (err) { setError(err instanceof Error ? err.message : 'Something went wrong.'); }
    finally { setBusyId(''); }
  }

  return (
    <section>
      <div className="mb-5">
        <h1 className="text-2xl font-extrabold">Group classes</h1>
        <p className="text-muted">Book your spot ahead — classes fill up fast in the evening.</p>
      </div>
      <Notice>{notice}</Notice>
      {error && <p role="alert" className="mb-4 rounded-lg bg-danger/10 px-3 py-2 text-sm font-semibold text-danger-text">{error}</p>}
      {classes.loading ? <LoadingState />
        : classes.error ? <ErrorState message={classes.error} onRetry={classes.reload} />
        : !classes.data?.data.length ? <EmptyState text="No classes on the schedule yet. Check back soon." />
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
                      <h2 className="font-bold">{c.name}</h2>
                      {classTrainerName(c) && <p className="text-sm text-muted">with {classTrainerName(c)}</p>}
                    </div>
                    {status && <span className="ms-auto"><StatusBadge status={status} /></span>}
                  </div>
                  <p className="text-sm font-semibold">{classWhen(c, locale)}</p>
                  {c.capacity != null && <p className="text-sm text-muted">{booked ?? 0} of {c.capacity} spots taken{full ? ' — full' : ''}</p>}
                  {c.description && <p className="text-sm text-muted">{c.description}</p>}
                  <RowActions>
                    {status ? (
                      <SmallButton variant="destructive" disabled={busyId === c.id} onClick={() => void act(c, 'cancel')}>
                        {busyId === c.id ? 'Cancelling…' : status === 'WAITLISTED' ? 'Leave waitlist' : 'Cancel booking'}
                      </SmallButton>
                    ) : (
                      <SmallButton variant="primary" disabled={busyId === c.id} onClick={() => void act(c, 'book')}>
                        {busyId === c.id ? 'Booking…' : full ? 'Join waitlist' : 'Book my spot'}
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
