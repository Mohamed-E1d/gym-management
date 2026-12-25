'use client';
import { PublicFooter, PublicNav } from '@/components/public-nav';
import { PlansSection } from '@/components/public-sections';
import { PageHero } from '@/components/showcase';
import { useLocale } from '@/lib/i18n';
export default function Page() {
  const { t } = useLocale();
  return (<><PublicNav /><main>
    <PageHero title={t('home.plansTitle')} text={t('home.plansText')} image="/images/hero.jpg" />
    <section className="mx-auto max-w-7xl px-4 py-14"><PlansSection /></section>
  </main><PublicFooter /></>);
}
