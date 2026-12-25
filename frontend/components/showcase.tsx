'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from 'next/link';
import { useEffect, useRef, type ReactNode } from 'react';
import { QrCode, Snowflake, Users, Zap } from 'lucide-react';
import { useApi } from '@/lib/use-api';
import { useLocale } from '@/lib/i18n';
import { formatDate, formatMoney, formatNumber, formatTime, isolateLtr } from '@/lib/format';
import { classDisplayName, planTitle, trainerDisplayName } from './public-labels';
const trainerName = (c: any) => c.trainer?.user?.name ?? c.trainer?.name ?? c.trainerName ?? '';
const when = (c: any) => { const s = c.startsAt ?? c.startAt; return s ? isolateLtr(`${formatDate(s)} · ${formatTime(s)}`) : ''; };

/** حركة ظهور عند التمرير — بتتحترم prefers-reduced-motion من CSS */
export function Reveal({ children, delay = 0, className = '' }: { children: ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // اللي عدى الشاشة خلاص (قفزة سكرول/أنكور) يظهر فورًا بدل ما يفضل مخفي
    const check = () => {
      const rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight && rect.bottom > 0) show();
      else if (rect.bottom <= 0) show();
    };
    const show = () => {
      el.classList.add('is-visible');
      io.disconnect();
      window.removeEventListener('scroll', check);
    };
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => { if (e.isIntersecting) show(); }),
      { threshold: 0.12 },
    );
    io.observe(el);
    window.addEventListener('scroll', check, { passive: true });
    check();
    return () => { io.disconnect(); window.removeEventListener('scroll', check); };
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
    ? ['من غير أعذار', 'اتمرّن تقيل', 'HIIT', 'بوكسينج', 'باورليفتينج', 'تدريب خاص']
    : ['NO EXCUSES', 'TRAIN STRONG', 'HIIT', 'BOXING', 'POWERLIFTING', 'PERSONAL TRAINING'];
  const row = [...words, ...words];
  return (
    <div className="flex h-11 items-center overflow-hidden bg-[#ff6b1a] text-[#16100b]" aria-hidden>
      <div className="marquee-track flex w-max items-center gap-3 pe-3 text-[15px] font-black uppercase tracking-[2px] rtl:tracking-normal">
        {[...row, ...row].map((w, i) => (
          <span key={i} className="flex items-center gap-3 whitespace-nowrap">{w} <span aria-hidden>✦</span></span>
        ))}
      </div>
    </div>
  );
}

/** كارت اللايف في الموكاب — بأقرب كلاس حقيقي وأماكنه الفاضية */
export function NextClassCard() {
  const { t, locale } = useLocale();
  const { data } = useApi<{ data: any[] }>('/api/v1/public/classes');
  const spotsOf = (c: any) => c.spotsLeft ?? Math.max(0, (c.capacity ?? 0) - (c.bookedCount ?? c.enrolledCount ?? 0));
  // أول كلاس فيه مكان فعليًا، ولو كله مكتمل نعرض أقرب كلاس بحالة الانتظار
  const next = data?.data?.find((c) => spotsOf(c) > 0) ?? data?.data?.[0];
  const spots = next ? spotsOf(next) : null;
  const full = spots != null && spots <= 0;
  return (
    <div className={`w-full max-w-[300px] border border-white/20 border-s-4 bg-[#0a0c0f]/75 p-4 text-white backdrop-blur-md lg:w-[250px] ${full ? 'border-s-red-500' : 'border-s-green-500'}`}>
      <p className="flex items-start gap-2">
        <span className={`dot-pulse mt-2.5 size-[9px] shrink-0 rounded-full ${full ? 'bg-red-500' : 'bg-green-500'}`} aria-hidden />
        <strong className="text-[30px] font-extrabold leading-tight rtl:leading-[1.35]">
          {spots == null ? t('home.openNow') : full ? t('home.classFull') : `${formatNumber(spots)} ${t('home.spotsLeft')}`}
        </strong>
      </p>
      {next && (
        <p className="mt-1 text-[13px] leading-relaxed text-slate-300">
          {t('home.nextClass')}: <bdi>{classDisplayName(next.name, locale)}</bdi>
          {trainerName(next) ? <> {t('home.with')} <bdi>{trainerDisplayName(trainerName(next), locale)}</bdi></> : ''}
          <span className="block" dir="auto">{when(next)}</span>
          {full && next.waitlistCount ? (
            <span className="block">{t('home.waitlistCount', { count: formatNumber(next.waitlistCount) })}</span>
          ) : null}
        </p>
      )}
      <Link href="/classes" className="mt-2 inline-flex min-h-11 items-center font-bold text-[#ffb27a] hover:text-white">
        {full ? t('home.joinWaitlist') : t('home.bookSpot')}
      </Link>
    </div>
  );
}

/** شريط أسعار الهيرو في الموكاب — من الخطط الحقيقية وبنفس الترتيب */
export function HeroPlans() {
  const { t, locale } = useLocale();
  const { data } = useApi<{ data: any[] }>('/api/v1/public/plans');
  const plans = [...(data?.data ?? [])].sort((a, b) =>
    (a.isFamily ? 1 : 0) - (b.isFamily ? 1 : 0) || a.durationDays - b.durationDays);
  if (!plans.length) return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-3.5" aria-hidden>
      {[0, 1, 2, 3].map((i) => <div key={i} className="h-[104px] animate-pulse border border-white/15 bg-[#0d1014]/85" />)}
    </div>
  );
  const monthly = plans.find((x) => !x.isFamily && x.durationDays <= 31);
  const note = (plan: any) => {
    if (plan.isFamily) return t('home.trainTogether');
    if (plan.durationDays >= 180) return t('home.bestValueFreeze');
    if (monthly && plan.durationDays > 31) {
      const save = Number(monthly.price) * Math.round(plan.durationDays / 30) - Number(plan.price);
      if (save > 0) return t('home.saveAmount', { amount: formatMoney(save) });
    }
    return t('home.fullAccessClasses');
  };
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-3.5">
      {plans.map((plan) => {
        const pop = !plan.isFamily && plan.durationDays === 90;
        return (
          <Link key={plan.id} href={`/signup?planId=${plan.id}`}
            className={`block border p-4 backdrop-blur-md transition-colors lg:px-5 lg:py-[18px] ${pop ? 'border-[#ff6b1a] bg-[#ff6b1a]/15' : 'border-white/15 bg-[#0d1014]/85 hover:border-white/40'}`}>
            <small className="text-[11px] font-black uppercase tracking-[1.5px] text-[#fdba74] rtl:tracking-normal">
              {pop ? `${t('home.mostJoined')} · ` : ''}{plan.isFamily ? `${planTitle(plan, t, locale)} · ${formatNumber(plan.maxFamilyMembers ?? 4)} ${t('home.people')}` : <bdi>{planTitle(plan, t, locale)}</bdi>}
            </small>
            <strong className="my-1 block whitespace-nowrap text-[24px] font-extrabold leading-none tabular-nums sm:text-[27px]">
              {formatMoney(plan.price)}
            </strong>
            <span className="text-[13px] text-slate-300">{note(plan)}</span>
          </Link>
        );
      })}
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
      <div className="relative px-5 py-16 sm:px-8 lg:px-14 lg:py-20">
        <Reveal>
          <p dir="ltr" className="font-bold uppercase tracking-widest text-orange-400 rtl:text-right">{t('brand.name')}</p>
          <h2 className="cond mt-2 max-w-xl text-[42px] font-black uppercase leading-[.95] rtl:leading-[1.3] sm:text-[54px]">{t('home.whyTitle')}</h2>
        </Reveal>
        <div className="mt-10 grid max-w-3xl gap-4 sm:grid-cols-2">
          {items.map((item, i) => (
            <Reveal key={item.title} delay={i * 90}>
              <div className="glass-card h-full p-5 transition-transform duration-300 hover:-translate-y-1">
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
        <p dir="ltr" className="fade-up font-bold uppercase tracking-widest text-orange-400 rtl:text-right">IRON HOUSE</p>
        <h1 className="fade-up mt-2 max-w-3xl text-4xl font-extrabold uppercase leading-tight rtl:leading-[1.35] sm:text-6xl" style={{ animationDelay: '90ms' }}>{title}</h1>
        {text && <p className="fade-up mt-3 max-w-2xl text-lg text-white/85" style={{ animationDelay: '180ms' }}>{text}</p>}
      </div>
    </section>
  );
}

export function SectionHeading({ kicker, title, text }: { kicker: string; title: string; text?: string }) {
  return (
    <Reveal>
      <p className="flex items-center gap-3 font-bold uppercase tracking-widest text-primary-text rtl:tracking-normal">
        <span className="h-0.5 w-10 bg-primary" aria-hidden /> {kicker}
      </p>
      <h2 className="mt-2 text-3xl font-extrabold uppercase leading-tight rtl:leading-[1.4] sm:text-4xl">{title}</h2>
      {text && <p className="mb-6 mt-2 max-w-2xl text-muted">{text}</p>}
    </Reveal>
  );
}
