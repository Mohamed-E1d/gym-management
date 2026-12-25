'use client';

import { use } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Award, CalendarClock, Clock3 } from 'lucide-react';
import { PublicFooter, PublicNav } from '@/components/public-nav';
import type { Trainer } from '@/components/public-sections';
import {
  certificationLabel, specializationLabel, trainerBioText, trainerDisplayName, trainerPhotoFor,
} from '@/components/public-labels';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { useApi } from '@/lib/use-api';
import { formatMoney, formatNumber, formatTimeRange, WEEKDAYS_AR, WEEKDAYS_EN } from '@/lib/format';
import { useLocale } from '@/lib/i18n';

type TrainerDetail = Trainer & {
  availability: { weekday: number; startTime: string; endTime: string }[];
};

export default function TrainerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, error, loading, reload } = useApi<{ data: TrainerDetail }>(
    `/api/v1/public/trainers/${id}`,
  );
  const { locale, t } = useLocale();
  const days = locale === 'ar' ? WEEKDAYS_AR : WEEKDAYS_EN;
  const trainer = data?.data;
  const displayName = trainer ? trainerDisplayName(trainer.user.name, locale) : '';
  const BackIcon = locale === 'ar' ? ArrowRight : ArrowLeft;
  return (
    <>
      <PublicNav />
      <main className="mx-auto max-w-4xl px-4 py-10 sm:py-14">
        {loading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : !trainer ? (
          <EmptyState />
        ) : (
          <>
            <Link href="/trainers" className="mb-4 inline-flex min-h-11 items-center gap-2 font-bold text-primary-text hover:underline">
              <BackIcon size={18} aria-hidden /> {t('common.backToTrainers')}
            </Link>
            <article className="overflow-hidden rounded-3xl border border-border bg-surface shadow-sm">
              <div className="photo-card relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={trainerPhotoFor(trainer.user.name)}
                  alt=""
                  aria-hidden
                  className="h-72 w-full object-cover sm:h-96"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/35 to-transparent" aria-hidden />
                <span className="absolute end-4 top-4 bg-[#ff6b1a] px-3 py-1.5 text-sm font-black text-[#16100b] sm:end-6 sm:top-6">
                  {formatMoney(trainer.sessionPrice)} {t('common.perSession')}
                </span>
                <div className="absolute inset-x-0 bottom-0 p-5 text-white sm:p-8">
                  <p className="text-xs font-black uppercase tracking-[2px] text-[#ffb27a] rtl:tracking-normal">
                    <bdi>{specializationLabel(trainer.specialization, locale)}</bdi>
                    {' · '}{formatNumber(trainer.experienceYears)} {t('common.yearsExperience')}
                  </p>
                  <h1 className="cond mt-1 text-[40px] font-black uppercase leading-none rtl:leading-[1.25] sm:text-[52px]">
                    <bdi>{displayName}</bdi>
                  </h1>
                  <p className="mt-2">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${trainer.acceptingClients ? 'bg-green-900 text-green-300' : 'bg-red-900 text-red-300'}`}>
                      {trainer.acceptingClients ? t('common.accepting') : t('common.fullyBooked')}
                    </span>
                  </p>
                </div>
              </div>

              <div className="p-5 sm:p-8">
                <p className="max-w-2xl text-[17px] leading-relaxed">{trainerBioText(trainer, t, locale)}</p>

                <dl className="mt-7 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-2xl bg-background p-4">
                    <dt className="flex items-center gap-2 text-sm font-bold text-muted">
                      <Clock3 size={16} aria-hidden /> {t('common.experience')}
                    </dt>
                    <dd className="mt-1 text-xl font-extrabold">
                      {formatNumber(trainer.experienceYears)} {t('common.yearsExperience')}
                    </dd>
                  </div>
                  <div className="rounded-2xl bg-background p-4">
                    <dt className="text-sm font-bold text-muted">{t('common.sessionPrice')}</dt>
                    <dd className="mt-1 whitespace-nowrap text-xl font-extrabold tabular-nums">
                      {formatMoney(trainer.sessionPrice)}
                    </dd>
                  </div>
                  <div className="rounded-2xl bg-background p-4">
                    <dt className="flex items-center gap-2 text-sm font-bold text-muted">
                      <Award size={16} aria-hidden /> {t('common.certifications')}
                    </dt>
                    <dd className="mt-1 text-xl font-extrabold">
                      <bdi>{certificationLabel(trainer.certifications, locale)}</bdi>
                    </dd>
                  </div>
                </dl>

                <h2 className="mb-3 mt-8 flex items-center gap-2 text-xl font-extrabold">
                  <CalendarClock size={20} className="text-primary-text" aria-hidden />
                  {t('common.weeklyAvailability')}
                </h2>
                {trainer.availability.length ? (
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {trainer.availability.map((w, i) => (
                      <li key={i} className="flex items-center justify-between gap-3 rounded-xl border border-border px-4 py-3">
                        <span className="font-bold">{days[w.weekday]}</span>
                        <span className="font-semibold tabular-nums text-muted">{formatTimeRange(w.startTime, w.endTime)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-muted">{t('common.empty')}</p>
                )}

                <div className="mt-8 flex flex-wrap items-center gap-4">
                  {trainer.acceptingClients ? (
                    <Link
                      href="/signup"
                      className="btn-skew inline-flex min-h-[52px] items-center bg-[#ff6b1a] px-9 text-lg font-black text-[#16100b]"
                    >
                      {t('common.bookSession')}
                    </Link>
                  ) : (
                    <span className="inline-flex min-h-[52px] items-center rounded-xl bg-background px-6 text-lg font-extrabold text-muted" aria-disabled="true">
                      {t('common.fullyBooked')}
                    </span>
                  )}
                  <p className="max-w-sm text-sm leading-relaxed text-muted">{t('common.bookSessionNote')}</p>
                </div>
              </div>
            </article>
          </>
        )}
      </main>
      <PublicFooter />
    </>
  );
}
