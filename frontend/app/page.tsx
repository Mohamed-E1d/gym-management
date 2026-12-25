'use client';

import Link from 'next/link';
import { ArrowDown, Clock, MapPin, MessageCircle } from 'lucide-react';
import { GYM_WHATSAPP, PublicFooter, PublicNav } from '@/components/public-nav';
import { ClassesSection, PlansSection, PtPackagesSection, TrainersSection } from '@/components/public-sections';
import { Marquee, NextClassCard, Reveal, SectionHeading, WhyIronHouse } from '@/components/showcase';
import { useLocale } from '@/lib/i18n';

export default function HomePage() {
  const { t } = useLocale();
  return (
    <>
      <PublicNav />
      <main>
        {/* هيرو ملء الشاشة بصورة تمرين حقيقية */}
        <section className="relative flex min-h-[92svh] items-end overflow-hidden bg-charcoal text-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/hero.jpg" alt={t('home.heroTitle')} className="kenburns absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#171a21] via-[#171a21]/70 to-[#171a21]/35" aria-hidden />
          <div className="absolute inset-0 bg-gradient-to-r from-[#171a21]/70 via-transparent to-transparent rtl:bg-gradient-to-l" aria-hidden />
          <div className="relative mx-auto grid w-full max-w-6xl items-end gap-8 px-4 pb-14 pt-36 lg:grid-cols-[1.5fr_1fr]">
            <div>
              <p className="fade-up flex items-center gap-3 font-bold uppercase tracking-widest text-orange-400">
                <span className="h-0.5 w-12 bg-primary" aria-hidden /> {t('home.heroKicker')}
              </p>
              <h1 className="fade-up mt-4 max-w-3xl text-5xl font-extrabold uppercase leading-[0.98] sm:text-7xl" style={{ animationDelay: '100ms' }}>
                {t('home.heroTitle')}
              </h1>
              <p className="fade-up mt-5 max-w-xl text-lg leading-relaxed text-white/85" style={{ animationDelay: '200ms' }}>{t('home.heroText')}</p>
              <div className="fade-up mt-8 flex flex-wrap gap-3" style={{ animationDelay: '300ms' }}>
                <Link href="/signup" className="inline-flex min-h-12 items-center rounded-lg bg-primary px-7 text-base font-extrabold uppercase tracking-wide text-primary-foreground transition-transform hover:-translate-y-0.5">
                  {t('common.joinNow')}
                </Link>
                <Link href="/plans" className="glass-card inline-flex min-h-12 items-center rounded-lg px-7 font-bold text-white transition-transform hover:-translate-y-0.5">
                  {t('home.seePlans')}
                </Link>
              </div>
              <p className="fade-up mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold text-white/75" style={{ animationDelay: '400ms' }}>
                <span className="inline-flex items-center gap-2"><MapPin size={16} className="text-orange-400" aria-hidden />{t('home.address')}</span>
                <span className="inline-flex items-center gap-2"><Clock size={16} className="text-orange-400" aria-hidden />{t('home.hours')}</span>
              </p>
            </div>
            <div className="fade-up" style={{ animationDelay: '350ms' }}>
              <NextClassCard />
            </div>
          </div>
          <a href="#plans" aria-label={t('home.seePlans')} className="absolute bottom-4 left-1/2 hidden -translate-x-1/2 text-white/70 lg:block">
            <ArrowDown className="animate-bounce" aria-hidden />
          </a>
        </section>

        <Marquee />

        <section id="plans" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:py-20">
          <SectionHeading kicker={t('nav.plans')} title={t('home.plansTitle')} text={t('home.plansText')} />
          <PlansSection />
        </section>

        <WhyIronHouse />

        <section className="mx-auto max-w-6xl px-4 py-16 sm:py-20">
          <SectionHeading kicker={t('nav.classes')} title={t('home.classesTitle')} text={t('home.classesText')} />
          <ClassesSection />
        </section>

        {/* تدريب خاص — صورة وكلام جنب بعض */}
        <section className="bg-charcoal text-white">
          <div className="mx-auto grid max-w-6xl items-stretch lg:grid-cols-2">
            <div className="photo-card relative min-h-72 overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/pt.jpg" alt={t('home.ptTitle')} loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-[#171a21]/70 to-transparent" aria-hidden />
            </div>
            <div className="px-4 py-14 sm:px-10 sm:py-16">
              <Reveal>
                <p className="flex items-center gap-3 font-bold uppercase tracking-widest text-orange-400">
                  <span className="h-0.5 w-10 bg-primary" aria-hidden /> {t('nav.personalTraining')}
                </p>
                <h2 className="mt-2 text-3xl font-extrabold uppercase leading-tight sm:text-4xl">{t('home.ptTitle')}</h2>
                <p className="mb-8 mt-3 max-w-xl leading-relaxed text-white/80">{t('home.ptText')}</p>
              </Reveal>
              <PtPackagesSection dark />
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-16 sm:py-20">
          <SectionHeading kicker={t('nav.trainers')} title={t('home.trainersTitle')} />
          <TrainersSection />
        </section>

        {/* زيارة المكان */}
        <section className="relative overflow-hidden bg-charcoal text-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/class.jpg" alt="" aria-hidden loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-50" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#171a21] via-[#171a21]/75 to-transparent rtl:bg-gradient-to-l" aria-hidden />
          <div className="relative mx-auto max-w-6xl px-4 py-16 sm:py-24">
            <Reveal>
              <h2 className="max-w-xl text-3xl font-extrabold uppercase leading-tight sm:text-5xl">{t('home.visitTitle')}</h2>
              <p className="mt-4 flex items-center gap-2 font-semibold text-white/85"><MapPin size={18} className="text-orange-400" aria-hidden />{t('home.address')}</p>
              <p className="mt-1 flex items-center gap-2 font-semibold text-white/85"><Clock size={18} className="text-orange-400" aria-hidden />{t('home.hours')}</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/signup" className="inline-flex min-h-12 items-center rounded-lg bg-primary px-7 font-extrabold uppercase tracking-wide text-primary-foreground transition-transform hover:-translate-y-0.5">
                  {t('common.joinNow')}
                </Link>
                <a href={GYM_WHATSAPP} target="_blank" rel="noreferrer" className="glass-card inline-flex min-h-12 items-center gap-2 rounded-lg px-6 font-bold text-white transition-transform hover:-translate-y-0.5">
                  <MessageCircle size={18} aria-hidden />{t('home.whatsapp')}
                </a>
              </div>
            </Reveal>
          </div>
        </section>
      </main>
      <PublicFooter />
    </>
  );
}
