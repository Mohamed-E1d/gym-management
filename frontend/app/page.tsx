'use client';

import Link from 'next/link';
import { Clock, MapPin, MessageCircle } from 'lucide-react';
import { GYM_WHATSAPP, PublicFooter, PublicNav } from '@/components/public-nav';
import { ClassesSection, PtPackagesSection, TrainersSection } from '@/components/public-sections';
import { HeroPlans, Marquee, NextClassCard, Reveal, WhyIronHouse } from '@/components/showcase';
import { useLocale } from '@/lib/i18n';
import { formatMoney } from '@/lib/format';

/** الهوم على موكاب v2 حرفيًا: ناف شفاف فوق الصورة، عنوان ثلاثي،
 *  كارت لايف فوق يمين، شريط أسعار داخل الهيرو، وشريط برتقالي تحت. */
export default function HomePage() {
  const { t } = useLocale();
  return (
    <div className="overflow-x-clip bg-[#0b0d10] text-white">
      <PublicNav overlay />
      <main>
        <section className="relative overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/hero.jpg" alt="" aria-hidden
            className="absolute inset-0 h-full w-full object-cover object-[62%_18%] [filter:saturate(1.15)_contrast(1.08)]" />
          <div aria-hidden className="absolute inset-0 bg-[linear-gradient(90deg,rgba(5,6,8,.94)_8%,rgba(5,6,8,.62)_46%,rgba(5,6,8,.12)_78%),linear-gradient(0deg,rgba(5,6,8,.92),transparent_42%)] rtl:bg-[linear-gradient(270deg,rgba(5,6,8,.94)_8%,rgba(5,6,8,.62)_46%,rgba(5,6,8,.12)_78%),linear-gradient(0deg,rgba(5,6,8,.92),transparent_42%)]" />

          {/* كروت الأسعار في التدفق الطبيعي بعد الزرارين مش absolute فوق الهيرو:
              الموضع المطلق كان بيركب فوق الفقرة والزرار على الديسكتوب الواسع
              لما العنوان العربي يطول. الـpb بيحجز مكان شريط الماركي تحت. */}
          <div className="relative px-5 pb-16 pt-28 sm:px-8 lg:min-h-[800px] lg:px-14 lg:pb-28 lg:pt-[118px]">
            <div className="fade-up max-w-[760px]">
              <p className="hero-kicker text-[13px] font-black uppercase tracking-[3px] text-[#ffb27a]">{t('home.heroKicker')}</p>
              <h1 className="cond hero-title my-3.5 text-[52px] font-black uppercase leading-[.92] tracking-[-1px] sm:text-[64px] lg:text-[74px]">
                {t('home.heroLine1')}<br />
                <span className="text-stroke">{t('home.heroLine2')}</span><br />
                <span className="text-[#ff6b1a]">{t('home.heroLine3')}</span>
              </h1>
              <p className="mb-7 max-w-[540px] text-[17.5px] leading-[1.55] text-slate-200">{t('home.heroText')}</p>
              <div className="flex flex-wrap items-center gap-3">
                <Link href="/signup" className="btn-skew inline-flex min-h-[52px] items-center bg-[#ff6b1a] px-[30px] font-black tracking-wide text-[#16100b] rtl:tracking-normal">
                  {t('home.startFor', { price: formatMoney(500) })}
                </Link>
                {/* من غير btn-skew: القص بياكل جوانب البوردر وبيبان مكسور */}
                <Link href="#classes" className="inline-flex min-h-[52px] items-center border-2 border-white/85 bg-black/25 px-7 font-extrabold text-white backdrop-blur-sm">
                  {t('home.seeClasses')}
                </Link>
              </div>
            </div>

            <div className="fade-up mt-8 lg:absolute lg:end-14 lg:top-[150px] lg:mt-0" style={{ animationDelay: '200ms' }}>
              <NextClassCard />
            </div>

            <div id="plans" className="fade-up mt-10 scroll-mt-24 lg:mt-16" style={{ animationDelay: '300ms' }}>
              <HeroPlans />
            </div>
          </div>

          <div className="relative lg:absolute lg:inset-x-0 lg:bottom-0">
            <Marquee />
          </div>
        </section>

        {/* المدربين — موكاب 02 */}
        <section className="px-5 py-16 sm:px-8 lg:px-14 lg:py-20">
          <Reveal>
            <div className="mb-10 flex flex-wrap items-end justify-between gap-6">
              <h2 className="cond text-[42px] font-black uppercase leading-[.95] rtl:leading-[1.3] sm:text-[54px]">
                {t('home.coachesTitle1')}<br /><span className="text-[#ff6b1a]">{t('home.coachesTitle2')}</span>
              </h2>
              <p className="max-w-sm leading-relaxed text-slate-400">{t('home.coachesText')}</p>
            </div>
          </Reveal>
          <TrainersSection />
        </section>

        {/* كلاسات النهاردة — جدول موكاب 02 */}
        <section id="classes" className="scroll-mt-8 px-5 pb-16 sm:px-8 lg:px-14 lg:pb-20">
          <Reveal><ClassesSection /></Reveal>
        </section>

        <WhyIronHouse />

        {/* تدريب خاص — صورة وكلام جنب بعض */}
        <section className="bg-[#0b0d10] text-white">
          <div className="grid items-stretch lg:grid-cols-2">
            <div className="photo-card relative min-h-72 overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/pt.jpg" alt={t('home.ptTitle')} loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent" aria-hidden />
            </div>
            <div className="px-5 py-14 sm:px-8 lg:px-14 lg:py-16">
              <Reveal>
                <p className="text-[13px] font-black uppercase tracking-[3px] text-[#ffb27a] rtl:tracking-normal">{t('nav.personalTraining')}</p>
                <h2 className="cond mt-2 text-[42px] font-black uppercase leading-[.95] rtl:leading-[1.3]">{t('home.ptTitle')}</h2>
                <p className="mb-8 mt-3 max-w-xl leading-relaxed text-slate-300">{t('home.ptText')}</p>
              </Reveal>
              <PtPackagesSection dark />
            </div>
          </div>
        </section>

        {/* زيارة المكان */}
        <section className="relative overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/class.jpg" alt="" aria-hidden loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-50" />
          <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(5,6,8,.95),rgba(5,6,8,.65)_55%,transparent)] rtl:bg-[linear-gradient(270deg,rgba(5,6,8,.95),rgba(5,6,8,.65)_55%,transparent)]" aria-hidden />
          <div className="relative px-5 py-16 sm:px-8 lg:px-14 lg:py-24">
            <Reveal>
              <h2 className="cond max-w-xl text-[42px] font-black uppercase leading-[.95] rtl:leading-[1.3] sm:text-[54px]">{t('home.visitTitle')}</h2>
              <p className="mt-4 flex items-center gap-2 font-semibold text-white/85"><MapPin size={18} className="text-[#ff6b1a]" aria-hidden />{t('home.address')}</p>
              <p className="mt-1 flex items-center gap-2 font-semibold text-white/85"><Clock size={18} className="text-[#ff6b1a]" aria-hidden />{t('home.hours')}</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/signup" className="btn-skew inline-flex min-h-[52px] items-center bg-[#ff6b1a] px-[30px] font-black text-[#16100b]">
                  {t('common.joinNow')}
                </Link>
                <a href={GYM_WHATSAPP} target="_blank" rel="noreferrer" className="btn-skew inline-flex min-h-[52px] items-center gap-2 border-2 border-white/85 px-7 font-extrabold text-white">
                  <MessageCircle size={18} aria-hidden />{t('home.whatsapp')}
                </a>
              </div>
            </Reveal>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
