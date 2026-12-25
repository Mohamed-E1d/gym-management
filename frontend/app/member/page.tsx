'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from 'next/link';
import { KpiCard } from '@/components/list-page';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Card } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/badge';
import { useApi } from '@/lib/use-api';
import { formatDate, formatDateTime } from '@/lib/format';
import { MemberQrCard } from '@/components/member-qr';
import { Notice } from '@/components/crud';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';

function PaidNotice() {
  const params = useSearchParams();
  return params.get('paid') ? <Notice>Payment done — your membership is sorted. Welcome in.</Notice> : null;
}
export default function MemberDashboard() {
  const { data, error, loading, reload } = useApi<{ data: any }>('/api/v1/member/dashboard');
  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <EmptyState />;
  const d = data.data;
  return (
    <section>
      <h1 className="mb-5 text-2xl font-extrabold">Dashboard</h1>
      <Suspense fallback={null}><PaidNotice /></Suspense>
      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard
          label="Membership"
          value={d.membership ? <StatusBadge status={d.membership.status} /> : 'None'}
        />
        <KpiCard label="PT sessions remaining" value={d.remainingSessions ?? '—'} />
        <KpiCard
          label="Next session"
          value={d.nextSession ? formatDateTime(d.nextSession.startAt) : '—'}
        />
      </div>
      <Card className="mt-6">
        {d.membership ? (
          <p>
            Your membership is active until <strong>{formatDate(d.membership.endDate)}</strong>.
            {d.ptEnrollment
              ? ` Personal training with ${d.ptEnrollment.trainer.user.name} until ${formatDate(d.ptEnrollment.endsAt)}.`
              : ' Add a personal trainer to level up.'}
          </p>
        ) : (
          <p>
            No active membership.{' '}
            <Link href="/plans" className="font-semibold text-primary-text">Choose a plan</Link>{' '}
            and pay online to activate it right away.
          </p>
        )}
        <p className="mt-3 text-sm text-muted">
          Cancellation policy: cancel more than 12 hours before a session to keep your credit.
        </p>
      </Card>
      <MemberQrCard />
    </section>
  );
}
