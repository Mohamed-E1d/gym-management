'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import { Field, FormDialog, Notice, RowActions, SmallButton, Textarea } from '@/components/crud';
import { StatusBadge } from '@/components/ui/badge';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { formatDateTime } from '@/lib/format';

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

export default function TrainerSessionsPage() {
  const { data, error, loading, reload } = useApi<{ data: any[] }>('/api/v1/trainer/schedule');
  const [notice, setNotice] = useState('');
  const [target, setTarget] = useState<{ session: any; action: Action } | null>(null);
  const [reason, setReason] = useState('');

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  const rows = data?.data ?? [];
  const booked = rows.filter((s) => s.status === 'BOOKED');
  const settled = rows.filter((s) => s.status !== 'BOOKED');
  const copy = target ? COPY[target.action] : null;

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

  function row(session: any, withActions: boolean) {
    return (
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
          {withActions && (
            <RowActions>
              <SmallButton variant="primary" onClick={() => start(session, 'complete')}>
                Complete
              </SmallButton>
              <SmallButton onClick={() => start(session, 'no-show')}>No-show</SmallButton>
              <SmallButton variant="destructive" onClick={() => start(session, 'request-cancel')}>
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
      <div className="mb-5">
        <h1 className="text-2xl font-extrabold">Sessions</h1>
        <p className="text-muted">Your sessions for the week ahead. Wrap each one up after it happens.</p>
      </div>

      <Notice>{notice}</Notice>

      {rows.length === 0 ? (
        <EmptyState text="No sessions coming up this week." />
      ) : (
        <>
          {booked.length > 0 && (
            <>
              <h2 className="mb-3 text-xl font-extrabold">Still to happen</h2>
              <div className="grid gap-3">{booked.map((s) => row(s, true))}</div>
            </>
          )}
          {settled.length > 0 && (
            <>
              <h2 className="mb-3 mt-8 text-xl font-extrabold">Already settled</h2>
              <div className="grid gap-3">{settled.map((s) => row(s, false))}</div>
            </>
          )}
        </>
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
