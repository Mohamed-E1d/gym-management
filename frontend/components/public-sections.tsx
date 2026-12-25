'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from 'next/link';
import { useApi } from '@/lib/use-api';
import { formatDate, formatMoney, formatNumber, formatTime, formatTimeRange, isolateLtr, WEEKDAYS_AR, WEEKDAYS_EN } from '@/lib/format';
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
  if (sAt) {
    const range = eAt ? formatTimeRange(sAt, eAt) : formatTime(sAt);
    return isolateLtr(`${formatDate(sAt)} · ${range}`);
  }
  const day = typeof weekday === 'number' ? days[weekday] : weekday;
  const time = c.startTime ? formatTimeRange(c.startTime, c.endTime) : '';
  return [day, time].filter(Boolean).join(' · ') || '—';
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
          {plan.id === bestId && <span className="absolute end-0 top-0 rounded-es-xl bg-primary px-3 py-1 text-xs font-extrabold uppercase tracking-wide text-primary-foreground rtl:tracking-normal">{t('home.bestValue')}</span>}
          <h3 className="font-bold"><bdi>{plan.name}</bdi></h3>
          {plan.isFamily && (
            <p className="mt-1 text-sm font-semibold text-primary-text">
              {t('common.familyPlan')}{plan.maxFamilyMembers ? ` · ${t('common.upToMembers', { count: formatNumber(plan.maxFamilyMembers) })}` : ''}
            </p>
          )}
          <p className="my-3 text-4xl font-extrabold tabular-nums">{formatMoney(plan.price)}</p>
          <p className="text-muted">{formatNumber(plan.durationDays)} {t('common.days')}</p>
          {plan.description && <p className="mt-2 text-sm text-muted">{plan.description}</p>}
          <div className="mt-auto pt-5">
            <Link href={`/signup?planId=${plan.id}`} className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-primary px-5 font-extrabold uppercase tracking-wide text-primary-foreground rtl:tracking-normal">{t('common.joinNow')}</Link>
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
          <h3 className="font-bold"><bdi>{pkg.name}</bdi></h3>
          <p className="my-3 text-4xl font-extrabold tabular-nums">{formatNumber(pkg.sessionCount)}</p>
          <p className={dark ? 'text-white/75' : 'text-muted'}>{t('common.sessions')} · {formatNumber(pkg.validityDays)} {t('common.days')}</p>
          {Number(pkg.discountPercent) > 0 && <p className={`mt-2 font-semibold ${dark ? 'text-orange-300' : 'text-success-text'}`}>{isolateLtr(`-${Number(pkg.discountPercent)}%`)}</p>}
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
          <article className="photo-card group relative h-full overflow-hidden bg-[#0b0d10] text-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photos[i % photos.length]} alt={trainer.user.name} loading="lazy" className="h-[340px] w-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black via-black/35 to-transparent" aria-hidden />
            <span className="absolute end-4 top-4 bg-[#ff6b1a] px-3 py-1.5 text-sm font-black text-[#16100b]">
              {t('home.from')} {formatMoney(trainer.sessionPrice)} {t('common.perSession')}
            </span>
            <div className="absolute inset-x-0 bottom-0 p-5">
              <p className="text-xs font-black uppercase tracking-[2px] text-[#ffb27a] rtl:tracking-normal">
                <bdi>{trainer.specialization}</bdi> · {formatNumber(trainer.experienceYears)} {t('common.yearsExperience')}
              </p>
              <h3 className="cond mt-1 text-[32px] font-black uppercase leading-none"><bdi>{trainer.user.name}</bdi></h3>
              <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-white/85">
                <bdi>{trainer.bio?.replace(`${trainer.user.name} — `, '').replace(' coach at IRON HOUSE.', '')}</bdi>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${trainer.acceptingClients ? 'bg-green-900 text-green-300' : 'bg-red-900 text-red-300'}`}>
                  {trainer.acceptingClients ? t('common.accepting') : t('common.fullyBooked')}
                </span>
              </p>
              <Link href={`/trainers/${trainer.userId}`} className="btn-skew mt-4 inline-flex min-h-11 items-center bg-white px-5 font-black text-[#16100b]">
                {t('home.trainWith')} <bdi>{trainer.user.name.split(' ')[0]}</bdi>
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
    <div className="border border-white/10 bg-[#12161d] text-white">
      <h3 className="cond px-5 pb-2 pt-5 text-xl font-black uppercase tracking-wide rtl:tracking-normal sm:px-7">{t('home.todaysClasses')}</h3>
      <ul>
        {data.data.map((c) => {
          const booked = c.bookedCount ?? c.enrolledCount ?? 0;
          const full = c.capacity != null && booked >= c.capacity;
          const pct = c.capacity ? Math.min(100, (booked / c.capacity) * 100) : 0;
          return (
            <li key={c.id} className="grid items-center gap-3 border-t border-white/10 px-5 py-4 sm:grid-cols-[130px_1fr_auto] sm:px-7 lg:grid-cols-[150px_1.4fr_1fr_220px_auto]">
              <span className="font-extrabold tabular-nums" dir="auto">{classWhen(c, locale)}</span>
              <span className="text-[17px]"><strong><bdi>{c.name}</bdi></strong>
                {classTrainerName(c) && <span className="text-slate-400"> {t('home.with')} <bdi>{classTrainerName(c).split(' ')[0]}</bdi></span>}
              </span>
              <span className="text-sm text-slate-400 tabular-nums">
                {isolateLtr(`${booked} / ${c.capacity}`)} {t('home.booked')}{c.waitlistCount ? ` · waitlist ${formatNumber(c.waitlistCount)}` : ''}
              </span>
              <span className="hidden h-2 overflow-hidden rounded-full bg-white/15 lg:block" role="img" aria-label={`${booked} / ${c.capacity}`}>
                <span className={`capacity-bar block h-full rounded-full ${full ? 'bg-red-500' : 'bg-[#ff6b1a]'}`} style={{ width: `${pct}%` }} />
              </span>
              <Link href="/signup" className={`inline-flex min-h-11 items-center justify-center px-5 font-extrabold ${full ? 'bg-white/10 text-white' : 'bg-white text-[#16100b]'}`}>
                {full ? t('home.joinWaitlist') : t('home.bookSpot')}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
