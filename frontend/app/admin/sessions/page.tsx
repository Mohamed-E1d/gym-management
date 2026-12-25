'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import { ListPage } from '@/components/list-page';
import { Field, FormDialog, Notice, RowActions, SmallButton, Textarea } from '@/components/crud';
import { StatusBadge } from '@/components/ui/badge';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useLocale } from '@/lib/i18n';

export default function SessionsPage() {
  const { t } = useLocale();
  const [notice, setNotice] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [cancelling, setCancelling] = useState<any | null>(null);
  const [reason, setReason] = useState('');

  async function cancel() {
    await api(`/api/v1/admin/pt-sessions/${cancelling.id}/cancel`, {
      method: 'POST',
      body: JSON.stringify(reason.trim() ? { reason: reason.trim() } : {}),
    });
    setNotice(
      `${t('app.session_cancelled_for_with_39e549', { v0: cancelling.member.name, v1: cancelling.trainer.user.name })} ` +
        t('app.the_credit_goes_back_to_13913a'),
    );
    setRefreshKey((k) => k + 1);
    setCancelling(null);
    setReason('');
  }

  return (
    <div>
      <Notice>{notice}</Notice>
      <ListPage<any>
        key={refreshKey}
        title={t('app.pt_sessions_bcd28d')}
        endpoint="/api/v1/admin/pt-sessions?pageSize=50"
        columns={[
          { label: t('app.member_858ba4'), render: (r) => r.member.name },
          { label: t('app.coach_a8cbab'), render: (r) => r.trainer.user.name },
          { label: t('app.start_a6122a'), render: (r) => <bdi dir="ltr">{formatDateTime(r.startAt)}</bdi> },
          { label: t('app.status_ec53a8'), render: (r) => <StatusBadge status={r.status} /> },
          {
            label: t('app.actions_06df33'),
            render: (r) =>
              r.status === 'BOOKED' ? (
                <RowActions>
                  <SmallButton
                    variant="ghost"
                    onClick={() => {
                      setCancelling(r);
                      setReason('');
                    }}
                  >
                    {t('app.cancel_session_011899')}</SmallButton>
                </RowActions>
              ) : (
                <span className="text-muted">—</span>
              ),
          },
        ]}
      />

      <FormDialog
        open={Boolean(cancelling)}
        title={t('app.cancel_this_session_0c9f9f')}
        description={
          cancelling
            ? `${t('app.with_28b1cc', { v0: cancelling.member.name, v1: cancelling.trainer.user.name, v2: formatDateTime(cancelling.startAt) })} ` +
              t('app.cancelling_from_here_refunds_the_982469')
            : undefined
        }
        submitLabel={t('app.cancel_session_011899')}
        pendingLabel={t('app.cancelling_9bdc91')}
        destructive
        onClose={() => setCancelling(null)}
        onSubmit={cancel}
      >
        <Field label={t('app.reason_optional_170556')} hint={t('app.kept_on_the_session_record_f31981')}>
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t('app.e_g_coach_is_sick_087c30')}
          />
        </Field>
      </FormDialog>
    </div>
  );
}
