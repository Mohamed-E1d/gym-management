'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import { Field, FormDialog, Input, Notice, RowActions, SmallButton, Textarea } from '@/components/crud';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/badge';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { formatDate, formatDateTime } from '@/lib/format';

type Action = 'complete' | 'no-show' | 'request-cancel';

const COPY: Record<
  Action,
  { title: string; submit: string; pending: string; destructive: boolean; explain: string; done: string }
> = {
  complete: {
    title: 'Mark session as completed?',
    submit: 'Complete session',
    pending: 'Completing…',
    destructive: false,
    explain: 'This uses one session from the member’s package and adds your commission.',
    done: 'Session completed. Your commission is on its way to your earnings.',
  },
  'no-show': {
    title: 'Mark as no-show?',
    submit: 'Mark no-show',
    pending: 'Saving…',
    destructive: true,
    explain: 'The member didn’t show up, so the session still counts as used from their package.',
    done: 'Marked as no-show. The session was deducted from the member’s package.',
  },
  'request-cancel': {
    title: 'Cancel this session?',
    submit: 'Cancel session',
    pending: 'Cancelling…',
    destructive: true,
    explain: 'The session goes back to the member’s package — they don’t lose it when you cancel.',
    done: 'Session cancelled and returned to the member’s package.',
  },
};

export default function TrainerSchedulePage() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [range, setRange] = useState('');
  const [rangeError, setRangeError] = useState('');
  const { data, error, loading, reload } = useApi<{ data: any[] }>(
    `/api/v1/trainer/schedule${range}`,
  );
  const [notice, setNotice] = useState('');
  const [target, setTarget] = useState<{ session: any; action: Action } | null>(null);
  const [reason, setReason] = useState('');

  const rows = data?.data ?? [];
  const copy = target ? COPY[target.action] : null;

  // بنجمع الحصص على أيام عشان الجدول يبقى سهل يتصفح
  const byDay = new Map<string, any[]>();
  for (const session of rows) {
    const day = formatDate(session.startAt);
    byDay.set(day, [...(byDay.get(day) ?? []), session]);
  }

  function applyRange() {
    setRangeError('');
    if (from && to && from > to) {
      setRangeError('The start date is after the end date. Swap them and try again.');
      return;
    }
    const params = new URLSearchParams();
    if (from) params.set('from', new Date(`${from}T00:00:00`).toISOString());
    if (to) params.set('to', new Date(`${to}T23:59:59`).toISOString());
    const query = params.toString();
    setRange(query ? `?${query}` : '');
  }

  function clearRange() {
    setFrom('');
    setTo('');
    setRangeError('');
    setRange('');
  }

  async function submit() {
    if (!target) return;
    await api(`/api/v1/trainer/sessions/${target.session.id}/${target.action}`, {
      method: 'POST',
      body: JSON.stringify(
        target.action === 'request-cancel' && reason.trim() ? { reason: reason.trim() } : {},
      ),
    });
    setNotice(COPY[target.action].done);
    setTarget(null);
    await reload();
  }

  function start(session: any, action: Action) {
    setNotice('');
    setReason('');
    setTarget({ session, action });
  }

  return (
    <section>
      <div className="mb-5">
        <h1 className="text-2xl font-extrabold">Schedule</h1>
        <p className="text-muted">
          {range ? 'Sessions in the period you picked.' : 'Your sessions for the week ahead, day by day.'}
        </p>
      </div>

      <div className="mb-5 flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-surface p-4">
        <div className="min-w-40 flex-1">
          <Field label="From">
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
        </div>
        <div className="min-w-40 flex-1">
          <Field label="To">
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
        </div>
        <Button onClick={applyRange}>Show</Button>
        {range && (
          <Button variant="outline" onClick={clearRange}>
            Back to this week
          </Button>
        )}
      </div>
      {rangeError && (
        <p role="alert" className="mb-4 rounded-lg bg-danger/10 px-3 py-2 text-sm font-semibold text-danger-text">
          {rangeError}
        </p>
      )}

      <Notice>{notice}</Notice>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : rows.length === 0 ? (
        <EmptyState text="No sessions in this period." />
      ) : (
        [...byDay.entries()].map(([day, daySessions]) => (
          <div key={day} className="mb-6">
            <h2 className="mb-3 text-lg font-extrabold">{day}</h2>
            <div className="grid gap-3">
              {daySessions.map((session) => (
                <div
                  key={session.id}
                  className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="font-semibold">{session.member.name}</p>
                    <p className="text-sm text-muted">{formatDateTime(session.startAt)}</p>
                  </div>
                  <div className="ms-auto flex flex-wrap items-center gap-2">
                    <StatusBadge status={session.status} />
                    {session.status === 'BOOKED' && (
                      <RowActions>
                        <SmallButton variant="primary" onClick={() => start(session, 'complete')}>
                          Complete
                        </SmallButton>
                        <SmallButton onClick={() => start(session, 'no-show')}>No-show</SmallButton>
                        <SmallButton
                          variant="destructive"
                          onClick={() => start(session, 'request-cancel')}
                        >
                          Cancel
                        </SmallButton>
                      </RowActions>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))
      )}

      <FormDialog
        open={target !== null}
        title={copy?.title ?? ''}
        description={
          target ? `${target.session.member.name} · ${formatDateTime(target.session.startAt)}` : undefined
        }
        submitLabel={copy?.submit ?? 'Confirm'}
        pendingLabel={copy?.pending}
        destructive={copy?.destructive}
        onClose={() => setTarget(null)}
        onSubmit={submit}
      >
        <p className="rounded-lg bg-background px-3 py-2 text-sm text-muted">{copy?.explain}</p>
        {target?.action === 'request-cancel' && (
          <Field label="Reason (optional)">
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Anything the member should know?"
            />
          </Field>
        )}
      </FormDialog>
    </section>
  );
}
