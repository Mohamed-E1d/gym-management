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
import { useLocale } from '@/lib/i18n';

type Action = 'complete' | 'no-show' | 'request-cancel';

const COPY: Record<
  Action,
  { title: string; submit: string; pending: string; destructive: boolean; explain: string; done: string }
> = {
  complete: {
    title: 'app.mark_session_as_completed_ea01ff',
    submit: 'app.complete_session_4d81ca',
    pending: 'app.completing_340d23',
    destructive: false,
    explain: 'app.this_uses_one_session_from_87c83e',
    done: 'app.session_completed_your_commission_is_287af6',
  },
  'no-show': {
    title: 'app.mark_as_no_show_2a75f3',
    submit: 'app.mark_no_show_31a0cd',
    pending: 'app.saving_eedf6b',
    destructive: true,
    explain: 'app.the_member_didn_t_show_0b111c',
    done: 'app.marked_as_no_show_the_e132b6',
  },
  'request-cancel': {
    title: 'app.cancel_this_session_0c9f9f',
    submit: 'app.cancel_session_011899',
    pending: 'app.cancelling_9bdc91',
    destructive: true,
    explain: 'app.the_session_goes_back_to_ab21cf',
    done: 'app.session_cancelled_and_returned_to_0548a5',
  },
};

export default function TrainerSchedulePage() {
  const { t } = useLocale();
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
      setRangeError(t('app.the_start_date_is_after_de8504'));
      return;
    }
    const params = new URLSearchParams();
    if (from) params.set(t('app.from_d98a07'), new Date(`${from}T00:00:00`).toISOString());
    if (to) params.set(t('app.to_01b6e2'), new Date(`${to}T23:59:59`).toISOString());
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
    setNotice(t(COPY[target.action].done));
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
        <h1 className="text-2xl font-extrabold">{t('app.schedule_25f734')}</h1>
        <p className="text-muted">
          {range ? t('app.sessions_in_the_period_you_371f07') : t('app.your_sessions_for_the_week_123370')}
        </p>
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
        <Button onClick={applyRange}>{t('app.show_498f79')}</Button>
        {range && (
          <Button variant="outline" onClick={clearRange}>
            {t('app.back_to_this_week_a01d79')}</Button>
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
        <EmptyState text={t('app.no_sessions_in_this_period_baeb28')} />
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
                    <p className="text-sm text-muted"><bdi dir="ltr">{formatDateTime(session.startAt)}</bdi></p>
                  </div>
                  <div className="ms-auto flex flex-wrap items-center gap-2">
                    <StatusBadge status={session.status} />
                    {session.status === 'BOOKED' && (
                      <RowActions>
                        <SmallButton variant="primary" onClick={() => start(session, 'complete')}>
                          {t('app.complete_ae94f8')}</SmallButton>
                        <SmallButton onClick={() => start(session, 'no-show')}>{t('app.no_show_41d59b')}</SmallButton>
                        <SmallButton
                          variant="destructive"
                          onClick={() => start(session, 'request-cancel')}
                        >
                          {t('app.cancel_ea4788')}</SmallButton>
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
        title={copy ? t(copy.title) : ''}
        description={
          target ? `${target.session.member.name} · ${formatDateTime(target.session.startAt)}` : undefined
        }
        submitLabel={copy ? t(copy.submit) : t('app.confirm_70d9be')}
        pendingLabel={copy ? t(copy.pending) : undefined}
        destructive={copy?.destructive}
        onClose={() => setTarget(null)}
        onSubmit={submit}
      >
        <p className="rounded-lg bg-background px-3 py-2 text-sm text-muted">{copy ? t(copy.explain) : null}</p>
        {target?.action === 'request-cancel' && (
          <Field label={t('app.reason_optional_170556')}>
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t('app.anything_the_member_should_know_d51b67')}
            />
          </Field>
        )}
      </FormDialog>
    </section>
  );
}
