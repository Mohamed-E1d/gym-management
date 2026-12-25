'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from 'next/link';
import { useEffect, useRef, type ReactNode } from 'react';
import { ArrowDown, Clock, Flame, QrCode, Snowflake, Users, Zap } from 'lucide-react';
import { useApi } from '@/lib/use-api';
import { useLocale } from '@/lib/i18n';
import { formatDate, formatTime } from '@/lib/format';
const trainerName = (c: any) => c.trainer?.user?.name ?? c.trainer?.name ?? c.trainerName ?? '';
const when = (c: any) => { const s = c.startsAt ?? c.startAt; return s ? `${formatDate(s)} · ${formatTime(s)}` : ''; };

/** حركة ظهور عند التمرير — بتتحترم prefers-reduced-motion من CSS */
export function Reveal({ children, delay = 0, className = '' }: { children: ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => { if (e.isIntersecting) { el.classList.add('is-visible'); io.disconnect(); } }),
      { threshold: 0.12 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className={`reveal ${className}`} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

export function Marquee() {
  const { locale } = useLocale();
  const words = locale === 'ar'
    ? ['من غير أعذار', 'اتمرّن تقيل', 'كلاسات كل يوم', 'مدربين معاك', 'ادخل بـ QR']
    : ['NO EXCUSES', 'TRAIN HEAVY', 'CLASSES EVERY DAY', 'COACHES ON THE FLOOR', 'QR ENTRY'];
  const row = [...words, ...words, ...words];
  return (
    <div className="overflow-hidden bg-primary py-3 text-primary-foreground" aria-hidden>
      <div className="marquee-track flex w-max items-center gap-8 pe-8 font-extrabold uppercase tracking-widest">
        {[...row, ...row].map((w, i) => (
          <span key={i} className="flex items-center gap-8 whitespace-nowrap">
            {w} <Flame size={18} />
          </span>
        ))}
      </div>
    </div>
  );
}

/** أقرب كلاس جاي من البيانات الحقيقية — مش رقم وهمي */
export function NextClassCard() {
  const { t } = useLocale();
  const { data } = useApi<{ data: any[] }>('/api/v1/public/classes');
  const next = data?.data?.[0];
  return (
    <div className="glass-card rounded-2xl p-5 text-white">
      <p className="flex items-center gap-2 text-sm font-bold uppercase tracking-widest text-orange-300">
        <span className="live-dot size-2.5 rounded-full bg-orange-400" aria-hidden />
        {t('home.openNow')}
      </p>
      <p className="mt-2 flex items-center gap-2 font-semibold">
        <Clock size={16} aria-hidden /> {t('home.hours')}
      </p>
      {next && (
        <p className="mt-3 border-t border-white/15 pt-3 text-sm text-white/85">
          {t('home.nextClass')}: <strong className="text-white">{next.name}</strong>
          {trainerName(next) ? ` · ${trainerName(next)}` : ''}
          <span className="block" dir="auto">{when(next)}</span>
          {next.capacity != null && (
            <span className="mt-1 block font-semibold text-orange-200">
              {next.spotsLeft ?? Math.max(0, next.capacity - (next.bookedCount ?? next.enrolledCount ?? 0))} {t('home.spotsLeft')}
            </span>
          )}
        </p>
      )}
      <Link href="/classes" className="mt-4 inline-flex min-h-11 items-center gap-2 font-bold text-orange-300 hover:text-orange-200">
        {t('home.bookSpot')} <ArrowDown size={16} className="-rotate-90 rtl:rotate-90" aria-hidden />
      </Link>
    </div>
  );
}

export function WhyIronHouse() {
  const { t } = useLocale();
  const items = [
    { icon: QrCode, title: t('home.whyQrTitle'), text: t('home.whyQrText') },
    { icon: Users, title: t('home.whyClassesTitle'), text: t('home.whyClassesText') },
    { icon: Zap, title: t('home.whyPtTitle'), text: t('home.whyPtText') },
    { icon: Snowflake, title: t('home.whyFreezeTitle'), text: t('home.whyFreezeText') },
  ];
  return (
    <section className="relative overflow-hidden bg-charcoal text-white">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/boxing.jpg" alt="" aria-hidden className="absolute inset-y-0 end-0 hidden h-full w-2/5 object-cover opacity-45 [mask-image:linear-gradient(to_left,black,transparent)] rtl:[mask-image:linear-gradient(to_right,black,transparent)] lg:block" />
      <div className="relative mx-auto max-w-6xl px-4 py-16 sm:py-20">
        <Reveal>
          <p className="font-bold uppercase tracking-widest text-orange-400">{t('brand.name')}</p>
          <h2 className="mt-2 max-w-xl text-3xl font-extrabold uppercase leading-tight sm:text-5xl">{t('home.whyTitle')}</h2>
        </Reveal>
        <div className="mt-10 grid max-w-3xl gap-4 sm:grid-cols-2">
          {items.map((item, i) => (
            <Reveal key={item.title} delay={i * 90}>
              <div className="glass-card h-full rounded-2xl p-5 transition-transform duration-300 hover:-translate-y-1">
                <item.icon size={26} className="text-orange-400" aria-hidden />
                <h3 className="mt-3 font-extrabold">{item.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-white/75">{item.text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

export function PageHero({ title, text, image }: { title: string; text?: string; image: string }) {
  return (
    <section className="relative overflow-hidden bg-charcoal text-white">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={image} alt="" aria-hidden className="kenburns absolute inset-0 h-full w-full object-cover opacity-55" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#171a21] via-[#171a21]/55 to-transparent" aria-hidden />
      <div className="relative mx-auto max-w-6xl px-4 pb-14 pt-24 sm:pt-32">
        <p className="fade-up font-bold uppercase tracking-widest text-orange-400">IRON HOUSE</p>
        <h1 className="fade-up mt-2 max-w-3xl text-4xl font-extrabold uppercase leading-tight sm:text-6xl" style={{ animationDelay: '90ms' }}>{title}</h1>
        {text && <p className="fade-up mt-3 max-w-2xl text-lg text-white/85" style={{ animationDelay: '180ms' }}>{text}</p>}
      </div>
    </section>
  );
}

export function SectionHeading({ kicker, title, text }: { kicker: string; title: string; text?: string }) {
  return (
    <Reveal>
      <p className="flex items-center gap-3 font-bold uppercase tracking-widest text-primary-text">
        <span className="h-0.5 w-10 bg-primary" aria-hidden /> {kicker}
      </p>
      <h2 className="mt-2 text-3xl font-extrabold uppercase leading-tight sm:text-4xl">{title}</h2>
      {text && <p className="mb-6 mt-2 max-w-2xl text-muted">{text}</p>}
    </Reveal>
  );
}
