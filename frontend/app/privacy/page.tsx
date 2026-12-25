import { PublicFooter, PublicNav } from '@/components/public-nav';

export default function Page() {
  return (
    <>
      <PublicNav />
      <main className="mx-auto max-w-3xl px-4 py-14">
        <h1 className="text-4xl font-extrabold capitalize">privacy</h1>
        <p className="mt-4 text-muted">
          IRON HOUSE demo system. Member data is used only to run memberships, personal
          training, attendance and payments. Financial records are kept for accounting.
        </p>
      </main>
      <PublicFooter />
    </>
  );
}
