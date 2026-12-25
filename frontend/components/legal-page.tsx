'use client';

import { GYM_WHATSAPP, PublicFooter, PublicNav } from './public-nav';
import { useLocale, type Locale } from '@/lib/i18n';

export type LegalContent = Record<Locale, {
  title: string;
  intro: string;
  updated: string;
  sections: { heading: string; body: string[] }[];
  contact: string;
}>;

/** قالب صفحات الخصوصية والشروط — المحتوى نفسه في كل صفحة، والعرض موحّد. */
export function LegalPage({ content }: { content: LegalContent }) {
  const { locale } = useLocale();
  const page = content[locale];
  return (
    <>
      <PublicNav />
      <main className="mx-auto max-w-3xl px-4 py-12 sm:py-16">
        <p dir="ltr" className="font-bold uppercase tracking-widest text-primary-text rtl:text-right">IRON HOUSE</p>
        <h1 className="mt-2 text-4xl font-extrabold leading-tight rtl:leading-[1.35]">{page.title}</h1>
        <p className="mt-2 text-sm font-semibold text-muted">{page.updated}</p>
        <p className="mt-5 text-[17px] leading-relaxed">{page.intro}</p>
        {page.sections.map((section) => (
          <section key={section.heading} className="mt-9">
            <h2 className="text-2xl font-extrabold leading-tight rtl:leading-[1.4]">{section.heading}</h2>
            {section.body.map((paragraph) => (
              <p key={paragraph} className="mt-3 leading-[1.9] text-foreground/85">{paragraph}</p>
            ))}
          </section>
        ))}
        <p className="mt-10 rounded-2xl border border-border bg-surface p-5 leading-relaxed">
          {page.contact}{' '}
          <a href={GYM_WHATSAPP} target="_blank" rel="noreferrer" className="font-extrabold text-primary-text hover:underline">
            WhatsApp
          </a>
        </p>
      </main>
      <PublicFooter />
    </>
  );
}
