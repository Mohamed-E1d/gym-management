'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Clock, Dumbbell, MapPin, Menu, MessageCircle, Phone, X } from 'lucide-react';
import { LanguageToggle, useLocale } from '@/lib/i18n';
import { ThemeToggle } from './theme-toggle';

export const GYM_WHATSAPP = 'https://wa.me/201001234567';
export const GYM_PHONE = '+201001234567';

const allLinks = [
  { href: '/plans', key: 'nav.plans' },
  { href: '/personal-training', key: 'nav.personalTraining' },
  { href: '/trainers', key: 'nav.trainers' },
  { href: '/classes', key: 'nav.classes' },
];

export function PublicNav({ overlay = false }: { overlay?: boolean }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const links = overlay ? [allLinks[0], allLinks[3], allLinks[2]] : allLinks;
  return (
    <header className={overlay ? "absolute inset-x-0 top-0 z-30 text-white" : "sticky top-0 z-20 border-b border-border bg-background/90 backdrop-blur"}>
      <nav className={overlay ? "flex items-center gap-1 px-4 py-5 sm:gap-4 sm:px-5 lg:px-14 lg:py-6" : "mx-auto flex max-w-6xl items-center gap-1 px-3 py-2 sm:gap-4 sm:px-4"} aria-label="Main">
        {overlay ? (
          <Link href="/" dir="ltr" className="flex min-h-11 shrink-0 items-center whitespace-nowrap text-[19px] font-black tracking-[1px] sm:text-[23px] sm:tracking-[2px]">IRON<span className="text-[#ff6b1a]">HOUSE</span></Link>
        ) : (
          <Link href="/" className="flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap text-[15px] font-extrabold tracking-wide sm:text-base">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground">
              <Dumbbell size={20} aria-hidden />
            </span>
            <bdi dir="ltr">{t('brand.name')}</bdi>
          </Link>
        )}
        <div className={overlay ? "ms-auto hidden items-center gap-[34px] text-[15px] font-bold md:flex" : "ms-auto hidden items-center gap-1 text-sm font-semibold md:flex"}>
          {links.map((l) => (
            <Link key={l.href} href={l.href} className={overlay ? "inline-flex min-h-11 items-center hover:text-[#ffb27a]" : "inline-flex min-h-11 items-center rounded-lg px-3 hover:bg-surface"}>{t(l.key)}</Link>
          ))}
        </div>
        <div className="ms-auto flex items-center gap-1 md:ms-0">
          <LanguageToggle />
          {!overlay && <ThemeToggle />}
          <Link href="/login" className={overlay ? "hidden min-h-11 items-center text-[15px] font-bold hover:text-[#ffb27a] sm:inline-flex" : "hidden min-h-11 items-center rounded-lg px-3 text-sm font-semibold hover:bg-surface sm:inline-flex"}>{t('nav.login')}</Link>
          <Link href="/signup" className={overlay ? "btn-skew inline-flex min-h-11 shrink-0 items-center whitespace-nowrap bg-[#ff6b1a] px-3 text-[13px] font-black text-[#16100b] sm:px-6 sm:text-[15px]" : "inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-lg bg-primary px-3 text-sm font-bold text-primary-foreground sm:px-4"}>{t('nav.join')}</Link>
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
            aria-label={open ? t('nav.closeMenu') : t('nav.menu')}
            className={overlay ? "grid min-h-11 min-w-11 place-items-center md:hidden" : "grid min-h-11 min-w-11 place-items-center rounded-lg hover:bg-surface md:hidden"}>
            {open ? <X size={22} aria-hidden /> : <Menu size={22} aria-hidden />}
          </button>
        </div>
      </nav>
      {open && (
        <div className={overlay ? "mx-5 border border-white/20 bg-[#0b0d10]/95 px-4 py-2 md:hidden" : "border-t border-border px-4 py-2 md:hidden"}>
          {links.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)}
              className="flex min-h-11 items-center rounded-lg px-3 font-semibold hover:bg-surface">{t(l.key)}</Link>
          ))}
          <Link href="/login" onClick={() => setOpen(false)} className="flex min-h-11 items-center rounded-lg px-3 font-semibold hover:bg-surface">{t('nav.login')}</Link>
        </div>
      )}
    </header>
  );
}

/** فوتر موحّد على كل الصفحات العامة باتجاه موكاب v2: داكن #0B0D10،
 *  برتقالي، حواف حادة وأزرار مقصوصة، صورة بوكسينج خفيفة على الطرف. */
export function PublicFooter() {
  const { t } = useLocale();
  const year = new Date().getFullYear();
  const heading = "text-[12px] font-black uppercase tracking-[3px] text-[#ffb27a] rtl:tracking-normal";
  const link = "inline-flex min-h-11 items-center font-semibold text-slate-300 transition-colors hover:text-[#ffb27a]";
  return (
    <footer className="relative overflow-hidden border-t-4 border-[#ff6b1a] bg-[#0b0d10] text-white">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/boxing.jpg" alt="" aria-hidden loading="lazy"
        className="absolute inset-y-0 end-0 hidden h-full w-1/3 object-cover opacity-25 [mask-image:linear-gradient(to_left,black,transparent)] rtl:[mask-image:linear-gradient(to_right,black,transparent)] md:block" />
      <div aria-hidden className="absolute inset-0 bg-[linear-gradient(90deg,rgba(11,13,16,.96)_55%,rgba(11,13,16,.55))] rtl:bg-[linear-gradient(270deg,rgba(11,13,16,.96)_55%,rgba(11,13,16,.55))]" />

      <div className="relative mx-auto grid max-w-[1400px] gap-10 px-5 pb-12 pt-14 sm:grid-cols-2 sm:px-8 lg:grid-cols-[1.4fr_.8fr_1fr_1fr] lg:px-14">
        <div>
          <Link href="/" dir="ltr" className="inline-flex min-h-11 items-center text-[26px] font-black tracking-[2px]">
            IRON<span className="text-[#ff6b1a]">HOUSE</span>
          </Link>
          <p className="mt-1 text-[13px] font-black uppercase tracking-[3px] text-[#ffb27a] rtl:tracking-normal">{t('brand.tagline')}</p>
          <p className="mt-4 max-w-sm leading-relaxed text-slate-400">{t('footer.blurb')}</p>
          <Link href="/signup" className="btn-skew mt-6 inline-flex min-h-[52px] items-center bg-[#ff6b1a] px-[30px] font-black tracking-wide text-[#16100b]">
            {t('nav.join')}
          </Link>
        </div>

        <nav aria-label={t('footer.explore')}>
          <h2 className={heading}>{t('footer.explore')}</h2>
          <ul className="mt-3 flex flex-col items-start">
            {allLinks.map((l) => (
              <li key={l.href}><Link href={l.href} className={link}>{t(l.key)}</Link></li>
            ))}
            <li><Link href="/login" className={link}>{t('nav.login')}</Link></li>
          </ul>
        </nav>

        <div>
          <h2 className={heading}>{t('footer.visit')}</h2>
          <p className="mt-4 flex items-start gap-2.5 font-semibold leading-relaxed text-slate-200">
            <MapPin size={18} className="mt-0.5 shrink-0 text-[#ff6b1a]" aria-hidden />
            {t('footer.address')}
          </p>
          <div className="mt-4 flex items-start gap-2.5 text-slate-300">
            <Clock size={18} className="mt-0.5 shrink-0 text-[#ff6b1a]" aria-hidden />
            <dl className="space-y-1.5">
              <div className="flex flex-wrap gap-x-2">
                <dt className="font-bold text-white">{t('footer.daysWeek')}</dt>
                <dd>{t('footer.hoursWeek')}</dd>
              </div>
              <div className="flex flex-wrap gap-x-2">
                <dt className="font-bold text-white">{t('footer.daysFriday')}</dt>
                <dd>{t('footer.hoursFriday')}</dd>
              </div>
            </dl>
          </div>
        </div>

        <div>
          <h2 className={heading}>{t('footer.contact')}</h2>
          <div className="mt-4 flex flex-col items-start gap-3">
            <a href={GYM_WHATSAPP} target="_blank" rel="noreferrer"
              className="btn-skew inline-flex min-h-[52px] items-center gap-2 bg-[#22c55e] px-7 font-black text-[#0b1f12]">
              <MessageCircle size={19} aria-hidden /> {t('footer.whatsapp')}
            </a>
            <a href={`tel:${GYM_PHONE}`}
              className="btn-skew inline-flex min-h-[52px] items-center gap-2 bg-white/10 px-7 font-extrabold text-white transition-colors hover:bg-white/20 hover:text-[#ffb27a]">
              <Phone size={18} aria-hidden />
              <span>{t('footer.call')}</span>
              <span dir="ltr">0100 123 4567</span>
            </a>
          </div>
        </div>
      </div>

      <div aria-hidden dir="ltr" className="cond relative select-none overflow-hidden text-center text-[15vw] font-black uppercase leading-[.78] tracking-tight text-white/[.06] lg:text-[190px]">
        Iron House
      </div>

      <div className="relative border-t border-white/10">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-6 gap-y-1 px-5 py-3 text-sm text-slate-400 sm:px-8 lg:px-14">
          <p><bdi dir="ltr">© {year} IRON HOUSE</bdi> — {t('footer.rights')}</p>
          <span className="ms-auto flex gap-5">
            <Link href="/privacy" className="inline-flex min-h-11 items-center font-semibold transition-colors hover:text-[#ffb27a]">{t('footer.privacy')}</Link>
            <Link href="/terms" className="inline-flex min-h-11 items-center font-semibold transition-colors hover:text-[#ffb27a]">{t('footer.terms')}</Link>
          </span>
        </div>
      </div>
    </footer>
  );
}
