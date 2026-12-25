'use client';
import { PublicFooter, PublicNav } from '@/components/public-nav';
import { PlansSection } from '@/components/public-sections';
import { useLocale } from '@/lib/i18n';
export default function Page() {
  const { t } = useLocale();
  return (<><PublicNav /><main className="mx-auto max-w-6xl px-4 py-14">
    <h1 className="mb-8 text-4xl font-extrabold">{t('home.plansTitle')}</h1><PlansSection />
  </main><PublicFooter /></>);
}
