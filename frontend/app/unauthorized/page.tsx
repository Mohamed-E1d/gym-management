import Link from 'next/link';
import { PublicNav } from '@/components/public-nav';

export default function UnauthorizedPage() {
  return (
    <>
      <PublicNav />
      <main className="mx-auto max-w-md px-4 py-20 text-center">
        <h1 className="text-4xl font-extrabold">403</h1>
        <p className="mt-2 text-muted">Your account does not have access to this area.</p>
        <Link href="/login" className="mt-6 inline-flex min-h-11 items-center rounded-lg bg-primary px-5 font-semibold text-primary-foreground">
          Sign in with another account
        </Link>
      </main>
    </>
  );
}
