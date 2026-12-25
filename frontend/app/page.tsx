import Link from 'next/link';
import messages from '@/messages/en.json';
import { PublicFooter, PublicNav } from '@/components/public-nav';
import { PlansSection, PtPackagesSection, TrainersSection } from '@/components/public-sections';

export default function HomePage() {
  return (
    <>
      <PublicNav />
      <main>
        <section className="bg-charcoal text-white">
          <div className="mx-auto max-w-6xl px-4 py-20">
            <p className="font-bold uppercase tracking-[0.2em] text-primary">{messages.brand.name}</p>
            <h1 className="mt-3 max-w-2xl text-5xl font-extrabold leading-tight sm:text-6xl">
              {messages.home.heroTitle}
            </h1>
            <p className="mt-4 max-w-xl text-lg text-white/70">{messages.home.heroText}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/plans" className="inline-flex min-h-11 items-center rounded-lg bg-primary px-6 font-semibold text-primary-foreground">
                See membership plans
              </Link>
              <Link href="/personal-training" className="inline-flex min-h-11 items-center rounded-lg border border-white/30 px-6 font-semibold">
                Personal training
              </Link>
            </div>
          </div>
        </section>
        {/* التسعير على خطوتين: العضوية الأول، وبعدين إضافة المدرب */}
        <section className="mx-auto max-w-6xl px-4 py-14">
          <h2 className="text-3xl font-extrabold">{messages.home.plansTitle}</h2>
          <p className="mb-6 mt-1 text-muted">{messages.home.plansText}</p>
          <PlansSection />
        </section>
        <section className="mx-auto max-w-6xl px-4 pb-14">
          <h2 className="text-3xl font-extrabold">{messages.home.ptTitle}</h2>
          <p className="mb-6 mt-1 text-muted">{messages.home.ptText}</p>
          <PtPackagesSection />
        </section>
        <section className="mx-auto max-w-6xl px-4 pb-16">
          <h2 className="mb-6 text-3xl font-extrabold">{messages.home.trainersTitle}</h2>
          <TrainersSection />
        </section>
      </main>
      <PublicFooter />
    </>
  );
}
