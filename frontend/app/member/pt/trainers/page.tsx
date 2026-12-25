'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { api, startCheckout } from '@/lib/api';
import { useRouter } from 'next/navigation';
import { useApi } from '@/lib/use-api';
import { formatMoney } from '@/lib/format';

export default function MemberTrainersPage() {
  const router = useRouter();
  const { data, error, loading, reload } = useApi<{ data: { trainers: any[]; packages: any[] } }>(
    '/api/v1/member/pt/trainers',
  );
  const [message, setMessage] = useState('');

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <EmptyState />;

  async function request(trainerId: string, packageId: string) {
    setMessage('');
    try {
      const res = await api<any>('/api/v1/member/pt/request', {
        method: 'POST',
        body: JSON.stringify({ trainerId, packageId }),
      });
      const ptEnrollmentId = res.data?.id ?? res.id;
      if (ptEnrollmentId) { router.push(await startCheckout({ ptEnrollmentId })); return; }
      setMessage('Package requested. Pay for it from your personal training page.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Request failed');
    }
  }

  return (
    <section>
      <h1 className="mb-2 text-2xl font-extrabold">Coaches & packages</h1>
      <p className="mb-6 text-muted">
        Train on your own with your membership, or add a coach with a session package.
      </p>
      {message && <p className="mb-4 rounded-lg bg-surface p-3 font-semibold">{message}</p>}
      <div className="grid gap-4 md:grid-cols-2">
        {data.data.trainers.map((trainer) => (
          <Card key={trainer.userId}>
            <h2 className="font-bold">{trainer.user.name}</h2>
            <p className="text-sm text-muted">
              {trainer.specialization} · {trainer.experienceYears} years ·{' '}
              {formatMoney(trainer.sessionPrice)} / session
            </p>
            <div className="mt-4 grid gap-2">
              {data.data.packages.map((pkg) => {
                const total =
                  Number(trainer.sessionPrice) * pkg.sessionCount * (1 - Number(pkg.discountPercent) / 100);
                return (
                  <div key={pkg.id} className="flex items-center justify-between gap-3 text-sm">
                    <span>
                      {pkg.sessionCount} sessions · {formatMoney(total)}
                      {Number(pkg.discountPercent) > 0 && ` (save ${Number(pkg.discountPercent)}%)`}
                    </span>
                    <Button
                      variant="outline"
                      disabled={!trainer.acceptingClients}
                      onClick={() => request(trainer.userId, pkg.id)}
                    >
                      Buy & pay online
                    </Button>
                  </div>
                );
              })}
            </div>
            {!trainer.acceptingClients && (
              <p className="mt-2 text-sm font-semibold text-danger-text">Fully booked</p>
            )}
          </Card>
        ))}
      </div>
    </section>
  );
}
