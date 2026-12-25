import { PublicFooter, PublicNav } from '@/components/public-nav';
import { TrainersSection } from '@/components/public-sections';

export default function TrainersPage() {
  return (
    <>
      <PublicNav />
      <main className="mx-auto max-w-6xl px-4 py-14">
        <h1 className="mb-8 text-4xl font-extrabold">Our coaches</h1>
        <TrainersSection />
      </main>
      <PublicFooter />
    </>
  );
}
