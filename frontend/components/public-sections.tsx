'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from 'next/link';
import { useApi } from '@/lib/use-api';
import { formatDate, formatMoney, formatNumber, formatTime, formatTimeRange, isolateLtr, WEEKDAYS_AR, WEEKDAYS_EN } from '@/lib/format';
import { useLocale } from '@/lib/i18n';
import { Card } from './ui/card';
import { Reveal } from './showcase';
import { EmptyState, ErrorState, LoadingState } from './states';
import {
  classDisplayName, durationLabel, packageTitle, planTitle, specializationLabel,
  trainerDisplayName, trainerPhotoFor,
} from './public-labels';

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
  const { t, locale } = useLocale();
  const { data, error, loading, reload } = useApi<{ data: Plan[] }>('/api/v1/public/plans');
  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data?.data.length) return <EmptyState text={t('common.empty')} />;
  // ترتيب ثابت: الفردي بالمدة وبعده العائلي — والشبكة على قد العدد عشان
  // ما يفضلش كارت وحيد في صف لوحده (٤ خطط = صف واحد على الديسكتوب).
  const plans = [...data.data].sort((a, b) =>
    (a.isFamily ? 1 : 0) - (b.isFamily ? 1 : 0) || a.durationDays - b.durationDays);
  const gridCols = plans.length === 4
    ? 'sm:grid-cols-2 lg:grid-cols-4'
    : plans.length === 2
      ? 'mx-auto max-w-3xl sm:grid-cols-2'
      : 'sm:grid-cols-2 lg:grid-cols-3';
  const individual = plans.filter((p) => !p.isFamily);
  const bestId = [...individual].sort((a, b) => Number(a.price) / a.durationDays - Number(b.price) / b.durationDays)[0]?.id;
  // سعر الشهر في أقصر باقة فردية هو مرجع حساب التوفير
  const base = individual[0];
  const baseMonthly = base ? Number(base.price) / (base.durationDays / 30) : 0;
  return (
    <div className={`grid gap-4 ${gridCols}`}>
      {plans.map((plan, i) => {
        const months = plan.durationDays / 30;
        const perMonth = Math.round(Number(plan.price) / months);
        const saving = !plan.isFamily && months > 1
          ? Math.round(baseMonthly * months - Number(plan.price))
          : 0;
        const perPerson = plan.isFamily && plan.maxFamilyMembers
          ? Math.round(Number(plan.price) / months / plan.maxFamilyMembers)
          : 0;
        return (
          <Reveal key={plan.id} delay={i * 90} className="h-full">
            <Card className={`lift relative flex h-full flex-col overflow-hidden text-center ${plan.id === bestId ? 'border-primary ring-2 ring-primary/60' : ''}`}>
              {plan.id === bestId && <span className="absolute end-0 top-0 rounded-es-xl bg-primary px-3 py-1 text-xs font-extrabold uppercase tracking-wide text-primary-foreground rtl:tracking-normal">{t('home.bestValue')}</span>}
              <h3 className="text-xl font-extrabold"><bdi>{planTitle(plan, t, locale)}</bdi></h3>
              {plan.isFamily && (
                <p className="mt-1 text-sm font-semibold text-primary-text">
                  {t('common.upToMembers', { count: formatNumber(plan.maxFamilyMembers ?? 4) })}
                </p>
              )}
              <p className="mb-1 mt-4 text-4xl font-extrabold tabular-nums">{formatMoney(plan.price)}</p>
              <p className="text-sm text-muted">
                {durationLabel(plan.durationDays, t)} · {formatNumber(plan.durationDays)} {t('common.days')}
              </p>
              {months > 1 && (
                <p className="mt-2 font-bold text-primary-text">
                  ≈ {formatMoney(perMonth)} {t('home.perMonth')}
                </p>
              )}
              {perPerson > 0 && (
                <p className="mt-2 font-bold text-primary-text">
                  {t('home.perPersonMonth', { amount: formatMoney(perPerson) })}
                </p>
              )}
              {saving > 0 && (
                <p className="mx-auto mt-3 rounded-full bg-success/10 px-3 py-1 text-sm font-extrabold text-success-text">
                  {t('home.saveVsMonthly', { amount: formatMoney(saving) })}
                </p>
              )}
              {plan.description && <p className="mt-2 text-sm text-muted"><bdi>{plan.description}</bdi></p>}
              <div className="mt-auto pt-5">
                <Link href={`/signup?planId=${plan.id}`} className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-primary px-5 font-extrabold uppercase tracking-wide text-primary-foreground rtl:tracking-normal">{t('common.joinNow')}</Link>
              </div>
            </Card>
          </Reveal>
        );
      })}
    </div>
  );
}

export function PtPackagesSection({ dark = false }: { dark?: boolean }) {
  const { t, locale } = useLocale();
  const packages = useApi<{ data: PtPackage[] }>('/api/v1/public/pt-packages');
  // سعر الباقة = سعر حصة المدرب × عدد الحصص بعد الخصم، فبنعرض «يبدأ من»
  // بأرخص سعر حصة متاح بدل ما نخفي السعر خالص.
  const trainers = useApi<{ data: Trainer[] }>('/api/v1/public/trainers');
  if (packages.loading || trainers.loading) return <LoadingState />;
  if (packages.error) return <ErrorState message={packages.error} onRetry={packages.reload} />;
  if (!packages.data?.data.length) return <EmptyState text={t('common.empty')} />;
  const sessionPrices = (trainers.data?.data ?? []).map((tr) => Number(tr.sessionPrice)).filter((n) => n > 0);
  const cheapestSession = sessionPrices.length ? Math.min(...sessionPrices) : null;
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {packages.data.data.map((pkg, i) => {
        const discount = Number(pkg.discountPercent) || 0;
        const total = cheapestSession != null
          ? Math.round(cheapestSession * pkg.sessionCount * (1 - discount / 100))
          : null;
        const perSession = total != null ? Math.round(total / pkg.sessionCount) : null;
        return (
          <Reveal key={pkg.id} delay={i * 90} className="h-full">
            <Card className={`lift relative flex h-full flex-col overflow-hidden p-5 text-center ${dark ? 'glass-card border-white/15 bg-transparent text-white' : ''}`}>
              {discount > 0 && (
                <span className="absolute end-0 top-0 rounded-es-xl bg-primary px-3 py-1 text-xs font-extrabold text-primary-foreground">
                  {t('home.discountOff', { percent: isolateLtr(`${discount}%`) })}
                </span>
              )}
              <h3 className="text-lg font-extrabold"><bdi>{packageTitle(pkg, t, locale)}</bdi></h3>
              {total != null ? (
                <>
                  <p className={`mt-4 text-sm font-bold ${dark ? 'text-orange-300' : 'text-primary-text'}`}>{t('home.from')}</p>
                  <p className="whitespace-nowrap text-[32px] font-extrabold leading-tight tabular-nums">{formatMoney(total)}</p>
                  <p className={`text-sm font-semibold ${dark ? 'text-white/75' : 'text-muted'}`}>
                    ≈ {formatMoney(perSession)} {t('common.perSession')}
                  </p>
                </>
              ) : (
                <p className="my-3 text-4xl font-extrabold tabular-nums">{formatNumber(pkg.sessionCount)}</p>
              )}
              <p className={`mt-3 ${dark ? 'text-white/75' : 'text-muted'}`}>
                {formatNumber(pkg.sessionCount)} {t('common.sessions')} · {t('common.validDays', { count: formatNumber(pkg.validityDays) })}
              </p>
              <p className={`mt-1 text-xs ${dark ? 'text-white/60' : 'text-muted'}`}>{t('home.priceDependsCoach')}</p>
              <div className="mt-auto pt-5">
                <Link
                  href="/trainers"
                  className={`inline-flex min-h-11 w-full items-center justify-center px-4 font-extrabold ${dark ? 'bg-white text-[#16100b]' : 'rounded-lg bg-primary text-primary-foreground'}`}
                >
                  {t('home.chooseCoach')}
                </Link>
              </div>
            </Card>
          </Reveal>
        );
      })}
    </div>
  );
}

export function TrainersSection() {
  const { t, locale } = useLocale();
  const { data, error, loading, reload } = useApi<{ data: Trainer[] }>('/api/v1/public/trainers');
  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data?.data.length) return <EmptyState text={t('common.empty')} />;
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {data.data.map((trainer, i) => {
        const displayName = trainerDisplayName(trainer.user.name, locale);
        return (
          <Reveal key={trainer.userId} delay={i * 90} className="h-full">
            <article className="photo-card group relative h-full overflow-hidden bg-[#0b0d10] text-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={trainerPhotoFor(trainer.user.name)} alt="" aria-hidden loading="lazy" className="h-[340px] w-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-black via-black/35 to-transparent" aria-hidden />
              <span className="absolute end-4 top-4 bg-[#ff6b1a] px-3 py-1.5 text-sm font-black text-[#16100b]">
                {t('home.from')} {formatMoney(trainer.sessionPrice)} {t('common.perSession')}
              </span>
              <div className="absolute inset-x-0 bottom-0 p-5">
                <p className="text-xs font-black uppercase tracking-[2px] text-[#ffb27a] rtl:tracking-normal">
                  <bdi>{specializationLabel(trainer.specialization, locale)}</bdi> · {formatNumber(trainer.experienceYears)} {t('common.yearsExperience')}
                </p>
                <h3 className="cond mt-1 text-[32px] font-black uppercase leading-none rtl:leading-[1.25]"><bdi>{displayName}</bdi></h3>
                <p className="mt-2">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${trainer.acceptingClients ? 'bg-green-900 text-green-300' : 'bg-red-900 text-red-300'}`}>
                    {trainer.acceptingClients ? t('common.accepting') : t('common.fullyBooked')}
                  </span>
                </p>
                <Link href={`/trainers/${trainer.userId}`} className="btn-skew mt-4 inline-flex min-h-11 items-center gap-1.5 bg-white px-5 font-black text-[#16100b]">
                  {t('home.trainWith')} <bdi>{displayName.split(' ')[0]}</bdi>
                </Link>
              </div>
            </article>
          </Reveal>
        );
      })}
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
      <h3 className="cond px-5 pb-2 pt-5 text-xl font-black uppercase tracking-wide rtl:leading-[1.4] rtl:tracking-normal sm:px-7">{t('home.todaysClasses')}</h3>
      <ul>
        {data.data.map((c) => {
          const booked = c.bookedCount ?? c.enrolledCount ?? 0;
          const spotsLeft = c.spotsLeft ?? (c.capacity != null ? Math.max(0, c.capacity - booked) : null);
          const full = spotsLeft != null && spotsLeft <= 0;
          const pct = c.capacity ? Math.min(100, (booked / c.capacity) * 100) : 0;
          const trainerName = classTrainerName(c);
          return (
            <li key={c.id} className="grid items-center gap-3 border-t border-white/10 px-5 py-4 sm:grid-cols-[130px_1fr_auto] sm:px-7 lg:grid-cols-[150px_1.4fr_1fr_220px_auto]">
              <span className="font-extrabold tabular-nums" dir="auto">{classWhen(c, locale)}</span>
              <span className="text-[17px]"><strong><bdi>{classDisplayName(c.name, locale)}</bdi></strong>
                {trainerName && <span className="text-slate-400"> {t('home.with')} <bdi>{trainerDisplayName(trainerName, locale).split(' ')[0]}</bdi></span>}
              </span>
              <span className="text-sm tabular-nums">
                <span className={`me-2 rounded-full px-2.5 py-0.5 text-xs font-extrabold ${full ? 'bg-red-900 text-red-300' : 'bg-green-900 text-green-300'}`}>
                  {full ? t('home.classFull') : t('home.available')}
                </span>
                <span className="text-slate-400">
                  {full
                    ? (c.waitlistCount ? t('home.waitlistCount', { count: formatNumber(c.waitlistCount) }) : `${isolateLtr(`${booked} / ${c.capacity}`)} ${t('home.booked')}`)
                    : `${formatNumber(spotsLeft)} ${t('home.spotsLeft')} · ${isolateLtr(`${booked} / ${c.capacity}`)} ${t('home.booked')}`}
                </span>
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
