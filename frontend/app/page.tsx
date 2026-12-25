'use client';

import Link from 'next/link';
import { MapPin, Clock, MessageCircle } from 'lucide-react';
import { GYM_WHATSAPP, PublicFooter, PublicNav } from '@/components/public-nav';
import { ClassesSection, PlansSection, PtPackagesSection, TrainersSection } from '@/components/public-sections';
import { useLocale } from '@/lib/i18n';

export default function HomePage() {
  const { t } = useLocale();
  return (
    <>
      <PublicNav />
      <main>
        <section className="hero">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:py-20">
            <p className="font-bold text-primary-text">{t('brand.name')}</p>
            <h1 className="mt-3 max-w-2xl text-4xl font-extrabold leading-tight sm:text-6xl">{t('home.heroTitle')}</h1>
            <p className="hero-muted mt-4 max-w-xl text-lg">{t('home.heroText')}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/plans" className="inline-flex min-h-11 items-center rounded-lg bg-primary px-6 font-bold text-primary-foreground">{t('home.seePlans')}</Link>
              <Link href="/classes" className="inline-flex min-h-11 items-center rounded-lg border border-current/30 px-6 font-semibold">{t('nav.classes')}</Link>
            </div>
            <div className="hero-muted mt-10 flex flex-wrap gap-x-8 gap-y-2 text-sm font-semibold">
              <span className="inline-flex items-center gap-2"><MapPin size={16} aria-hidden />{t('home.address')}</span>
              <span className="inline-flex items-center gap-2"><Clock size={16} aria-hidden />{t('home.hours')}</span>
            </div>
          </div>
        </section>
        <section className="mx-auto max-w-6xl px-4 py-14">
          <h2 className="text-3xl font-extrabold">{t('home.plansTitle')}</h2>
          <p className="mb-6 mt-1 text-muted">{t('home.plansText')}</p>
          <PlansSection />
        </section>
        <section className="mx-auto max-w-6xl px-4 pb-14">
          <h2 className="text-3xl font-extrabold">{t('home.classesTitle')}</h2>
          <p className="mb-6 mt-1 text-muted">{t('home.classesText')}</p>
          <ClassesSection />
        </section>
        <section className="mx-auto max-w-6xl px-4 pb-14">
          <h2 className="text-3xl font-extrabold">{t('home.ptTitle')}</h2>
          <p className="mb-6 mt-1 text-muted">{t('home.ptText')}</p>
          <PtPackagesSection />
        </section>
        <section className="mx-auto max-w-6xl px-4 pb-14">
          <h2 className="mb-6 text-3xl font-extrabold">{t('home.trainersTitle')}</h2>
          <TrainersSection />
        </section>
        <section className="mx-auto max-w-6xl px-4 pb-16">
          <div className="rounded-2xl border border-border bg-surface p-6 sm:p-8">
            <h2 className="text-2xl font-extrabold">{t('home.visitTitle')}</h2>
            <p className="mt-2 flex items-center gap-2 text-muted"><MapPin size={16} aria-hidden />{t('home.address')}</p>
            <p className="mt-1 flex items-center gap-2 text-muted"><Clock size={16} aria-hidden />{t('home.hours')}</p>
            <a href={GYM_WHATSAPP} target="_blank" rel="noreferrer" className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-5 font-bold text-primary-foreground">
              <MessageCircle size={18} aria-hidden />{t('home.whatsapp')}
            </a>
          </div>
        </section>
      </main>
      <PublicFooter />
    </>
  );
}
