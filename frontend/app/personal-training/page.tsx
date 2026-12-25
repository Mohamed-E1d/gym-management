'use client';
import { PublicFooter, PublicNav } from '@/components/public-nav';
import { PtPackagesSection, TrainersSection } from '@/components/public-sections';
import { useLocale } from '@/lib/i18n';
export default function Page() {
  const { t } = useLocale();
  return (<><PublicNav /><main className="mx-auto max-w-6xl px-4 py-14">
    <h1 className="text-4xl font-extrabold">{t('nav.personalTraining')}</h1>
    <p className="mb-8 mt-2 max-w-2xl text-muted">{t('home.ptText')}</p>
    <PtPackagesSection />
    <h2 className="mb-6 mt-14 text-3xl font-extrabold">{t('home.trainersTitle')}</h2>
    <TrainersSection />
  </main><PublicFooter /></>);
}
