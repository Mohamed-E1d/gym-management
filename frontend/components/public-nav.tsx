'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Dumbbell, Menu, MessageCircle, X } from 'lucide-react';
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
      <nav className={overlay ? "flex items-center gap-2 px-5 py-5 sm:gap-4 lg:px-14 lg:py-6" : "mx-auto flex max-w-6xl items-center gap-2 px-4 py-2 sm:gap-4"} aria-label="Main">
        {overlay ? (
          <Link href="/" className="flex min-h-11 items-center text-[23px] font-black tracking-[2px]">IRON<span className="text-[#ff6b1a]">HOUSE</span></Link>
        ) : (
          <Link href="/" className="flex min-h-11 items-center gap-2 font-extrabold tracking-wide">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground">
              <Dumbbell size={20} aria-hidden />
            </span>
            {t('brand.name')}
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
          <Link href="/signup" className={overlay ? "btn-skew inline-flex min-h-11 items-center bg-[#ff6b1a] px-6 text-[15px] font-black text-[#16100b]" : "inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground"}>{t('nav.join')}</Link>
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

export function PublicFooter({ dark = false }: { dark?: boolean }) {
  const { t } = useLocale();
  return (
    <footer className={dark ? "border-t border-white/10 bg-[#0b0d10] text-white" : "border-t border-border"}>
      <div className={dark ? "grid gap-6 px-5 py-10 text-sm sm:grid-cols-3 lg:px-14" : "mx-auto grid max-w-6xl gap-6 px-4 py-10 text-sm sm:grid-cols-3"}>
        <div>
          <p className="font-extrabold">{t('brand.name')}</p>
          <p className="mt-1 text-muted">{t('brand.tagline')}</p>
        </div>
        <div className="text-muted">
          <p>{t('footer.address')}</p>
          <p className="mt-1">{t('footer.hours')}</p>
        </div>
        <div className="flex flex-col items-start gap-1">
          <a href={GYM_WHATSAPP} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary-text">
            <MessageCircle size={18} aria-hidden /> {t('footer.whatsapp')}
          </a>
          <a href={`tel:${GYM_PHONE}`} className="inline-flex min-h-11 items-center font-semibold" dir="ltr">0100 123 4567</a>
          <span className="flex gap-4">
            <Link href="/privacy" className="inline-flex min-h-11 items-center text-muted">{t('footer.privacy')}</Link>
            <Link href="/terms" className="inline-flex min-h-11 items-center text-muted">{t('footer.terms')}</Link>
          </span>
        </div>
      </div>
    </footer>
  );
}
