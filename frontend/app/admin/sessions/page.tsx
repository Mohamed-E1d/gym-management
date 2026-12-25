'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import { ListPage } from '@/components/list-page';
import { Field, FormDialog, Notice, RowActions, SmallButton, Textarea } from '@/components/crud';
import { StatusBadge } from '@/components/ui/badge';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';

export default function SessionsPage() {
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
      `Session cancelled for ${cancelling.member.name} with ${cancelling.trainer.user.name}. ` +
        'The credit goes back to the member.',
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
        title="PT sessions"
        endpoint="/api/v1/admin/pt-sessions?pageSize=50"
        columns={[
          { label: 'Member', render: (r) => r.member.name },
          { label: 'Coach', render: (r) => r.trainer.user.name },
          { label: 'Start', render: (r) => formatDateTime(r.startAt) },
          { label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
          {
            label: 'Actions',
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
                    Cancel session
                  </SmallButton>
                </RowActions>
              ) : (
                <span className="text-muted">—</span>
              ),
          },
        ]}
      />

      <FormDialog
        open={Boolean(cancelling)}
        title="Cancel this session?"
        description={
          cancelling
            ? `${cancelling.member.name} with ${cancelling.trainer.user.name}, ${formatDateTime(cancelling.startAt)}. ` +
              'Cancelling from here refunds the credit to the member, and the member gets notified.'
            : undefined
        }
        submitLabel="Cancel session"
        pendingLabel="Cancelling…"
        destructive
        onClose={() => setCancelling(null)}
        onSubmit={cancel}
      >
        <Field label="Reason (optional)" hint="Kept on the session record.">
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Coach is sick, gym closed for maintenance…"
          />
        </Field>
      </FormDialog>
    </div>
  );
}
