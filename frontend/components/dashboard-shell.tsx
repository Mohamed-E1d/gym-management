'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Bell, Dumbbell, LogOut, Menu, X } from 'lucide-react';
import { api, type CurrentUser } from '@/lib/api';
import { cn } from '@/lib/utils';
import { ThemeToggle } from './theme-toggle';
import { LoadingState } from './states';

export type MenuItem = { href: string; label: string };

// هيكل الداشبورد: سايدبار ثابتة (درج في الموبايل) + توب بار.
// القوائم حسب الدور للتجربة بس — الحماية الحقيقية في الـAPI.
export function DashboardShell({
  role,
  menu,
  children,
}: {
  role: CurrentUser['role'];
  menu: MenuItem[];
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    api<{ user: CurrentUser }>('/api/v1/auth/me')
      .then(({ user }) => {
        if (user.role !== role) {
          router.replace('/unauthorized');
          return;
        }
        setUser(user);
      })
      .catch(() => router.replace('/login'));
    api<{ unread: number }>('/api/v1/notifications?pageSize=1')
      .then((d) => setUnread(d.unread))
      .catch(() => undefined);
  }, [role, router]);

  async function logout() {
    await api('/api/v1/auth/logout', { method: 'POST', body: '{}' }).catch(() => undefined);
    router.replace('/login');
  }

  if (!user) {
    return (
      <main className="mx-auto max-w-4xl p-6">
        <LoadingState />
      </main>
    );
  }

  const sidebar = (
    <div className="flex h-full flex-col bg-charcoal text-white">
      <Link href="/" className="flex items-center gap-2 px-5 py-5 font-extrabold tracking-wide">
        <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground">
          <Dumbbell size={20} />
        </span>
        IRON HOUSE
      </Link>
      <nav className="grid gap-1 px-3">
        {menu.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setOpen(false)}
            className={cn(
              'rounded-lg px-3 py-2.5 text-sm font-semibold text-white/80 hover:bg-white/10 hover:text-white',
              pathname === item.href && 'bg-primary text-primary-foreground hover:bg-primary',
            )}
          >
            {item.label}
          </Link>
        ))}
      </nav>
      <div className="mt-auto border-t border-white/10 p-4 text-sm">
        <p className="font-bold">{user.name}</p>
        <p className="text-white/60">{user.role}</p>
        <button
          onClick={logout}
          className="mt-3 inline-flex min-h-11 items-center gap-2 font-semibold text-white/80 hover:text-white"
        >
          <LogOut size={16} /> Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[260px_1fr]">
      <aside className="sticky top-0 hidden h-screen lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-20 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 start-0 w-72">
            <button
              className="absolute end-3 top-4 text-white"
              onClick={() => setOpen(false)}
              aria-label="Close menu"
            >
              <X />
            </button>
            {sidebar}
          </aside>
        </div>
      )}
      <div className="min-w-0">
        <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-border bg-background/90 px-4 py-3 backdrop-blur">
          <button className="lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu />
          </button>
          <span className="font-bold">{role} dashboard</span>
          <div className="ms-auto flex items-center gap-2">
            <span className="relative p-2" aria-label={`${unread} unread notifications`}>
              <Bell size={20} />
              {unread > 0 && (
                <span className="absolute -end-0.5 -top-0.5 grid size-5 place-items-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
                  {unread}
                </span>
              )}
            </span>
            <ThemeToggle />
          </div>
        </header>
        <main className="mx-auto max-w-6xl p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
