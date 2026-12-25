import Link from 'next/link';
import { Dumbbell } from 'lucide-react';
import messages from '@/messages/en.json';
import { ThemeToggle } from './theme-toggle';

export function PublicNav() {
  return (
    <header className="sticky top-0 z-10 border-b border-border bg-background/90 backdrop-blur">
      <nav className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3">
        <Link href="/" className="flex items-center gap-2 font-extrabold tracking-wide">
          <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground">
            <Dumbbell size={20} />
          </span>
          {messages.brand.name}
        </Link>
        <div className="ms-auto hidden items-center gap-5 text-sm font-semibold sm:flex">
          <Link href="/plans">{messages.nav.plans}</Link>
          <Link href="/personal-training">{messages.nav.personalTraining}</Link>
          <Link href="/trainers">{messages.nav.trainers}</Link>
        </div>
        <ThemeToggle />
        <Link
          href="/login"
          className="inline-flex min-h-11 items-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground"
        >
          {messages.nav.login}
        </Link>
      </nav>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="border-t border-border py-8 text-center text-sm text-muted">
      <p className="font-bold text-foreground">{messages.brand.name}</p>
      <p>{messages.brand.tagline}</p>
      <p className="mt-2 flex justify-center gap-4">
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
      </p>
    </footer>
  );
}
