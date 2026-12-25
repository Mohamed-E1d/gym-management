'use client';

import { use } from 'react';
import { PublicFooter, PublicNav } from '@/components/public-nav';
import type { Trainer } from '@/components/public-sections';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { useApi } from '@/lib/use-api';
import { formatMoney, WEEKDAYS_AR, WEEKDAYS_EN } from '@/lib/format';
import { useLocale } from '@/lib/i18n';
import Link from 'next/link';

export default function TrainerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, error, loading, reload } = useApi<{ data: Trainer & { availability: { weekday: number; startTime: string; endTime: string }[] } }>(
    `/api/v1/public/trainers/${id}`,
  );
  const { locale, t } = useLocale();
  const days = locale === 'ar' ? WEEKDAYS_AR : WEEKDAYS_EN;
  return (
    <>
      <PublicNav />
      <main className="mx-auto max-w-4xl px-4 py-14">
        {loading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : !data ? (
          <EmptyState />
        ) : (
          <Card>
            <div className="mb-4 grid size-20 place-items-center rounded-full bg-charcoal text-3xl font-extrabold text-white">
              {data.data.user.name.slice(0, 1)}
            </div>
            <h1 className="text-3xl font-extrabold">{data.data.user.name}</h1>
            <p className="text-muted">{data.data.specialization}</p>
            {data.data.bio && <p className="mt-4">{data.data.bio}</p>}
            <dl className="mt-6 grid gap-2 text-sm sm:grid-cols-2">
              <div><dt className="font-semibold text-muted">Experience</dt><dd>{data.data.experienceYears} years</dd></div>
              <div><dt className="font-semibold text-muted">Session price</dt><dd>{formatMoney(data.data.sessionPrice)}</dd></div>
              <div><dt className="font-semibold text-muted">Certifications</dt><dd>{data.data.certifications || '—'}</dd></div>
              <div><dt className="font-semibold text-muted">Status</dt><dd>{data.data.acceptingClients ? 'Accepting clients' : 'Fully booked'}</dd></div>
            </dl>
            <h2 className="mb-2 mt-6 font-bold">Weekly availability</h2>
            <ul className="grid gap-1 text-sm">
              {data.data.availability.map((w, i) => (
                <li key={i}>{days[w.weekday]}: {w.startTime} – {w.endTime}</li>
              ))}
            </ul>
            <Link href="/signup" className="mt-6 inline-flex min-h-11 items-center rounded-lg bg-primary px-5 font-bold text-primary-foreground">{t('common.joinNow')}</Link>
          </Card>
        )}
      </main>
      <PublicFooter />
    </>
  );
}
