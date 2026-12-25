'use client';

import Link from 'next/link';
import { useApi } from '@/lib/use-api';
import { formatMoney } from '@/lib/format';
import { Card } from './ui/card';
import { EmptyState, ErrorState, LoadingState } from './states';

type Plan = { id: string; name: string; price: string; durationDays: number; description?: string };
type PtPackage = { id: string; name: string; sessionCount: number; validityDays: number; discountPercent: string };
export type Trainer = {
  userId: string;
  specialization?: string;
  experienceYears: number;
  certifications?: string;
  bio?: string;
  sessionPrice: string;
  acceptingClients: boolean;
  user: { name: string };
};

export function PlansSection() {
  const { data, error, loading, reload } = useApi<{ data: Plan[] }>('/api/v1/public/plans');
  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data?.data.length) return <EmptyState text="No membership plans yet." />;
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {data.data.map((plan) => (
        <Card key={plan.id} className="text-center">
          <h3 className="font-bold">{plan.name}</h3>
          <p className="my-3 text-4xl font-extrabold tabular-nums">{formatMoney(plan.price)}</p>
          <p className="text-muted">{plan.durationDays} days</p>
          {plan.description && <p className="mt-2 text-sm text-muted">{plan.description}</p>}
          <Link
            href="/login"
            className="mt-5 inline-flex min-h-11 items-center rounded-lg bg-primary px-5 font-semibold text-primary-foreground"
          >
            Join now
          </Link>
        </Card>
      ))}
    </div>
  );
}

export function PtPackagesSection() {
  const { data, error, loading, reload } = useApi<{ data: PtPackage[] }>('/api/v1/public/pt-packages');
  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data?.data.length) return <EmptyState text="No personal training packages yet." />;
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {data.data.map((pkg) => (
        <Card key={pkg.id} className="text-center">
          <h3 className="font-bold">{pkg.name}</h3>
          <p className="my-3 text-4xl font-extrabold tabular-nums">{pkg.sessionCount}</p>
          <p className="text-muted">sessions · valid {pkg.validityDays} days</p>
          {Number(pkg.discountPercent) > 0 && (
            <p className="mt-2 font-semibold text-success">Save {Number(pkg.discountPercent)}%</p>
          )}
          <p className="mt-2 text-sm text-muted">Price depends on your coach&apos;s session rate.</p>
        </Card>
      ))}
    </div>
  );
}

export function TrainersSection() {
  const { data, error, loading, reload } = useApi<{ data: Trainer[] }>('/api/v1/public/trainers');
  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data?.data.length) return <EmptyState text="No coaches yet." />;
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {data.data.map((trainer) => (
        <Card key={trainer.userId}>
          <div className="mb-3 grid size-14 place-items-center rounded-full bg-charcoal text-xl font-extrabold text-white">
            {trainer.user.name.slice(0, 1)}
          </div>
          <h3 className="font-bold">{trainer.user.name}</h3>
          <p className="text-sm text-muted">{trainer.specialization}</p>
          <p className="mt-2 text-sm">{trainer.experienceYears} years experience</p>
          <p className="mt-1 font-semibold">{formatMoney(trainer.sessionPrice)} / session</p>
          <p className={trainer.acceptingClients ? 'mt-1 text-sm font-semibold text-success' : 'mt-1 text-sm font-semibold text-danger'}>
            {trainer.acceptingClients ? 'Accepting clients' : 'Fully booked'}
          </p>
          <Link href={`/trainers/${trainer.userId}`} className="mt-3 inline-block font-semibold text-primary">
            View coach
          </Link>
        </Card>
      ))}
    </div>
  );
}
