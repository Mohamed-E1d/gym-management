import { PublicFooter, PublicNav } from '@/components/public-nav';
import { PlansSection } from '@/components/public-sections';

export default function PlansPage() {
  return (
    <>
      <PublicNav />
      <main className="mx-auto max-w-6xl px-4 py-14">
        <h1 className="text-4xl font-extrabold">Gym membership plans</h1>
        <p className="mb-8 mt-2 text-muted">Step one: choose your membership and train on your own.</p>
        <PlansSection />
      </main>
      <PublicFooter />
    </>
  );
}
