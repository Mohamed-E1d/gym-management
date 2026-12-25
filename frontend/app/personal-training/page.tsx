'use client';
import { PublicFooter, PublicNav } from '@/components/public-nav';
import { PtPackagesSection, TrainersSection } from '@/components/public-sections';
import { PageHero, SectionHeading } from '@/components/showcase';
import { useLocale } from '@/lib/i18n';
export default function Page() {
  const { t } = useLocale();
  return (<><PublicNav /><main>
    <PageHero title={t('nav.personalTraining')} text={t('home.ptText')} image="/images/pt.jpg" />
    <section className="mx-auto max-w-6xl px-4 py-14">
      <PtPackagesSection />
      <div className="mt-16"><SectionHeading kicker={t('nav.trainers')} title={t('home.trainersTitle')} /></div>
      <TrainersSection />
    </section>
  </main><PublicFooter /></>);
}
