'use client';
import { PublicFooter, PublicNav } from '@/components/public-nav';
import { TrainersSection } from '@/components/public-sections';
import { PageHero } from '@/components/showcase';
import { useLocale } from '@/lib/i18n';
export default function Page() {
  const { t } = useLocale();
  return (<><PublicNav /><main>
    <PageHero title={t('home.trainersTitle')} text={t('home.coachesText')} image="/images/boxing.jpg" />
    <section className="mx-auto max-w-6xl px-4 py-14"><TrainersSection /></section>
  </main><PublicFooter /></>);
}
