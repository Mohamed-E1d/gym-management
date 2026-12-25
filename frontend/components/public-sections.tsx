'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from 'next/link';
import { useApi } from '@/lib/use-api';
import { formatDate, formatMoney, formatTime, WEEKDAYS_AR, WEEKDAYS_EN } from '@/lib/format';
import { useLocale } from '@/lib/i18n';
import { Card } from './ui/card';
import { Reveal } from './showcase';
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
  const sAt = c.startsAt ?? c.startAt; const eAt = c.endsAt ?? c.endAt;
  const start = sAt ? `${formatDate(sAt)} · ${formatTime(sAt)}` : null;
  if (start) return eAt ? `${start} – ${formatTime(eAt)}` : start;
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
  const bestId = [...data.data].sort((a, b) => Number(a.price) / a.durationDays - Number(b.price) / b.durationDays)[0]?.id;
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {data.data.map((plan, i) => (
        <Reveal key={plan.id} delay={i * 90} className="h-full">
        <Card className={`lift relative flex h-full flex-col overflow-hidden text-center ${plan.id === bestId ? 'border-primary ring-2 ring-primary/60' : ''}`}>
          {plan.id === bestId && <span className="absolute end-0 top-0 rounded-es-xl bg-primary px-3 py-1 text-xs font-extrabold uppercase tracking-wide text-primary-foreground">{t('home.bestValue')}</span>}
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
            <Link href={`/signup?planId=${plan.id}`} className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-primary px-5 font-extrabold uppercase tracking-wide text-primary-foreground">{t('common.joinNow')}</Link>
          </div>
        </Card>
        </Reveal>
      ))}
    </div>
  );
}

export function PtPackagesSection({ dark = false }: { dark?: boolean }) {
  const { t } = useLocale();
  const { data, error, loading, reload } = useApi<{ data: PtPackage[] }>('/api/v1/public/pt-packages');
  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data?.data.length) return <EmptyState text={t('common.empty')} />;
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {data.data.map((pkg, i) => (
        <Reveal key={pkg.id} delay={i * 90} className="h-full">
        <Card className={`lift h-full text-center ${dark ? 'glass-card border-white/15 bg-transparent text-white' : ''}`}>
          <h3 className="font-bold">{pkg.name}</h3>
          <p className="my-3 text-4xl font-extrabold tabular-nums">{pkg.sessionCount}</p>
          <p className={dark ? 'text-white/75' : 'text-muted'}>{t('common.sessions')} · {pkg.validityDays} {t('common.days')}</p>
          {Number(pkg.discountPercent) > 0 && <p className={`mt-2 font-semibold ${dark ? 'text-orange-300' : 'text-success-text'}`}>-{Number(pkg.discountPercent)}%</p>}
        </Card>
        </Reveal>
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
  const photos = ['/images/boxing.jpg', '/images/pt.jpg', '/images/class.jpg', '/images/hero.jpg'];
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {data.data.map((trainer, i) => (
        <Reveal key={trainer.userId} delay={i * 90} className="h-full">
          <article className="photo-card lift group relative h-full overflow-hidden rounded-2xl bg-charcoal text-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photos[i % photos.length]} alt={trainer.user.name} loading="lazy" className="h-80 w-full object-cover opacity-90" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#171a21] via-[#171a21]/35 to-transparent" aria-hidden />
            <div className="absolute inset-x-0 bottom-0 p-5">
              <p className="text-xs font-bold uppercase tracking-widest text-orange-400">{trainer.specialization}</p>
              <h3 className="mt-1 text-2xl font-extrabold uppercase">{trainer.user.name}</h3>
              <p className="mt-1 text-sm text-white/80">
                {trainer.experienceYears} {t('common.yearsExperience')} · {formatMoney(trainer.sessionPrice)} {t('common.perSession')}
              </p>
              <p className={trainer.acceptingClients ? 'mt-1 text-sm font-semibold text-green-300' : 'mt-1 text-sm font-semibold text-red-300'}>
                {trainer.acceptingClients ? t('common.accepting') : t('common.fullyBooked')}
              </p>
              <Link href={`/trainers/${trainer.userId}`} className="mt-3 inline-flex min-h-11 items-center rounded-lg bg-primary px-5 font-extrabold uppercase tracking-wide text-primary-foreground">
                {t('home.trainWith')} {trainer.user.name.split(' ')[0]}
              </Link>
            </div>
          </article>
        </Reveal>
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
      {data.data.map((c, i) => (
        <Reveal key={c.id} delay={i * 90} className="h-full">
        <Card className="lift photo-card h-full overflow-hidden !p-0">
          <div className="relative h-36 overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={i % 2 ? '/images/boxing.jpg' : '/images/class.jpg'} alt="" aria-hidden loading="lazy" className="h-full w-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#171a21]/85 to-transparent" aria-hidden />
            <h3 className="absolute bottom-3 start-4 text-xl font-extrabold uppercase text-white">{c.name}</h3>
          </div>
          <div className="p-5 pt-4">
          {classTrainerName(c) && <p className="text-sm text-muted">{classTrainerName(c)}</p>}
          <p className="mt-2 text-sm font-semibold" dir="auto">{classWhen(c, locale)}</p>
          {c.capacity != null && (
            <div className="mt-3">
              <div className="h-2 overflow-hidden rounded-full bg-border" role="img" aria-label={`${c.bookedCount ?? c.enrolledCount ?? 0} / ${c.capacity}`}>
                <div className="capacity-bar h-full rounded-full bg-primary" style={{ width: `${Math.min(100, ((c.bookedCount ?? c.enrolledCount ?? 0) / c.capacity) * 100)}%` }} />
              </div>
              <p className="mt-1 text-sm font-semibold text-muted">
                {c.spotsLeft ?? Math.max(0, c.capacity - (c.bookedCount ?? c.enrolledCount ?? 0))} {t('home.spotsLeft')} · {c.bookedCount ?? c.enrolledCount ?? 0} / {c.capacity}
              </p>
            </div>
          )}
          {c.description && <p className="mt-2 text-sm text-muted">{c.description}</p>}
          <Link href="/signup" className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-primary px-5 font-extrabold uppercase tracking-wide text-primary-foreground">{t('home.bookSpot')}</Link>
          </div>
        </Card>
        </Reveal>
      ))}
    </div>
  );
}
