import { PublicFooter, PublicNav } from '@/components/public-nav';
import { PtPackagesSection, TrainersSection } from '@/components/public-sections';

export default function PersonalTrainingPage() {
  return (
    <>
      <PublicNav />
      <main className="mx-auto max-w-6xl px-4 py-14">
        <h1 className="text-4xl font-extrabold">Personal training</h1>
        <p className="mb-8 mt-2 max-w-2xl text-muted">
          Step two (optional): add a coach. Buy a session package with the trainer you choose,
          book your sessions, and track your remaining credit. An active gym membership is required.
        </p>
        <PtPackagesSection />
        <h2 className="mb-6 mt-14 text-3xl font-extrabold">Choose your coach</h2>
        <TrainersSection />
      </main>
      <PublicFooter />
    </>
  );
}
