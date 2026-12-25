'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from 'next/link';
import { useApi } from '@/lib/use-api';
import { formatDate, formatMoney, formatTime, WEEKDAYS_AR, WEEKDAYS_EN } from '@/lib/format';
import { useLocale } from '@/lib/i18n';
import { Card } from './ui/card';
import { EmptyState, ErrorState, LoadingState } from './states';

export type Plan = { id: string; name: string; price: string; durationDays: number; description?: string; isFamily?: boolean; maxFamilyMembers?: number | null };
type PtPackage = { id: string; name: string; sessionCount: number; validityDays: number; discountPercent: string };
export type Trainer = {
  userId: string; specialization?: string; experienceYears: number; certifications?: string;
  bio?: string; sessionPrice: string; acceptingClients: boolean; user: { name: string };
};

export function classWhen(c: any, locale: string): string {
  const days = locale === 'ar' ? WEEKDAYS_AR : WEEKDAYS_EN;
  const weekday = c.weekday ?? c.dayOfWeek;
  const start = c.startAt ? `${formatDate(c.startAt)} · ${formatTime(c.startAt)}` : null;
  if (start) return c.endAt ? `${start} – ${formatTime(c.endAt)}` : start;
  const day = typeof weekday === 'number' ? days[weekday] : weekday;
  const time = c.startTime ? formatTime(c.startTime) : '';
  const end = c.endTime ? ` – ${formatTime(c.endTime)}` : '';
  return [day, time && `${time}${end}`].filter(Boolean).join(' · ') || '—';
}
export function classTrainerName(c: any): string {
  return c.trainer?.user?.name ?? c.trainer?.name ?? c.trainerName ?? '';
}

export function PlansSection() {
  const { t } = useLocale();
  const { data, error, loading, reload } = useApi<{ data: Plan[] }>('/api/v1/public/plans');
  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data?.data.length) return <EmptyState text={t('common.empty')} />;
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {data.data.map((plan) => (
        <Card key={plan.id} className="flex flex-col text-center">
          <h3 className="font-bold">{plan.name}</h3>
          {plan.isFamily && (
            <p className="mt-1 text-sm font-semibold text-primary-text">
              {t('common.familyPlan')}{plan.maxFamilyMembers ? ` · ${t('common.upToMembers', { count: plan.maxFamilyMembers })}` : ''}
            </p>
          )}
          <p className="my-3 text-4xl font-extrabold tabular-nums">{formatMoney(plan.price)}</p>
          <p className="text-muted">{plan.durationDays} {t('common.days')}</p>
          {plan.description && <p className="mt-2 text-sm text-muted">{plan.description}</p>}
          <div className="mt-auto pt-5">
            <Link href={`/signup?planId=${plan.id}`} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-5 font-bold text-primary-foreground">{t('common.joinNow')}</Link>
          </div>
        </Card>
      ))}
    </div>
  );
}

export function PtPackagesSection() {
  const { t } = useLocale();
  const { data, error, loading, reload } = useApi<{ data: PtPackage[] }>('/api/v1/public/pt-packages');
  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data?.data.length) return <EmptyState text={t('common.empty')} />;
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {data.data.map((pkg) => (
        <Card key={pkg.id} className="text-center">
          <h3 className="font-bold">{pkg.name}</h3>
          <p className="my-3 text-4xl font-extrabold tabular-nums">{pkg.sessionCount}</p>
          <p className="text-muted">{t('common.sessions')} · {pkg.validityDays} {t('common.days')}</p>
          {Number(pkg.discountPercent) > 0 && <p className="mt-2 font-semibold text-success-text">-{Number(pkg.discountPercent)}%</p>}
        </Card>
      ))}
    </div>
  );
}

export function TrainersSection() {
  const { t } = useLocale();
  const { data, error, loading, reload } = useApi<{ data: Trainer[] }>('/api/v1/public/trainers');
  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data?.data.length) return <EmptyState text={t('common.empty')} />;
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {data.data.map((trainer) => (
        <Card key={trainer.userId}>
          <div className="mb-3 grid size-14 place-items-center rounded-full bg-charcoal text-xl font-extrabold text-white" aria-hidden>
            {trainer.user.name.slice(0, 1)}
          </div>
          <h3 className="font-bold">{trainer.user.name}</h3>
          <p className="text-sm text-muted">{trainer.specialization}</p>
          <p className="mt-2 text-sm">{trainer.experienceYears} {t('common.yearsExperience')}</p>
          <p className="mt-1 font-semibold">{formatMoney(trainer.sessionPrice)} {t('common.perSession')}</p>
          <p className={trainer.acceptingClients ? 'mt-1 text-sm font-semibold text-success-text' : 'mt-1 text-sm font-semibold text-danger-text'}>
            {trainer.acceptingClients ? t('common.accepting') : t('common.fullyBooked')}
          </p>
          <Link href={`/trainers/${trainer.userId}`} className="mt-2 inline-flex min-h-11 items-center font-semibold text-primary-text">{t('common.viewCoach')}</Link>
        </Card>
      ))}
    </div>
  );
}

export function ClassesSection() {
  const { t, locale } = useLocale();
  const { data, error, loading, reload } = useApi<{ data: any[] }>('/api/v1/public/classes');
  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data?.data.length) return <EmptyState text={t('common.empty')} />;
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {data.data.map((c) => (
        <Card key={c.id}>
          <h3 className="font-bold">{c.name}</h3>
          {classTrainerName(c) && <p className="text-sm text-muted">{classTrainerName(c)}</p>}
          <p className="mt-2 text-sm font-semibold" dir="auto">{classWhen(c, locale)}</p>
          {c.capacity != null && <p className="mt-1 text-sm text-muted">{c.bookedCount ?? c.enrolledCount ?? 0} / {c.capacity}</p>}
          {c.description && <p className="mt-2 text-sm text-muted">{c.description}</p>}
          <Link href="/signup" className="mt-3 inline-flex min-h-11 items-center rounded-lg bg-primary px-5 font-bold text-primary-foreground">{t('common.joinNow')}</Link>
        </Card>
      ))}
    </div>
  );
}
