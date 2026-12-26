'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Bell, Dumbbell, LogOut, Menu, X } from 'lucide-react';
import { api, type CurrentUser } from '@/lib/api';
import { cn } from '@/lib/utils';
import { LanguageToggle, useLocale } from '@/lib/i18n';
import { formatDateTime } from '@/lib/format';
import { ThemeToggle } from './theme-toggle';
import { enumText } from './display';
import { LoadingState } from './states';

export type MenuItem = { href: string; label: string; labelKey?: string };

function NotificationBell() {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<any[]>([]);
  const [unread, setUnread] = useState(0);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const ref = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setState('loading');
    try {
      const d = await api<any>('/api/v1/notifications?pageSize=20');
      setItems(d.data ?? d.notifications ?? []);
      setUnread(d.unread ?? d.unreadCount ?? (d.data ?? []).filter((n: any) => !n.readAt && !n.isRead).length);
      setState('idle');
    } catch { setState('error'); }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) { if (!ref.current?.contains(e.target as Node)) setOpen(false); }
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') setOpen(false); }
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);

  async function markRead(n: any) {
    if (n.readAt || n.isRead) return;
    try {
      await api(`/api/v1/notifications/${n.id}/read`, { method: 'POST', body: '{}' });
      setItems((xs) => xs.map((x) => x.id === n.id ? { ...x, readAt: new Date().toISOString(), isRead: true } : x));
      setUnread((u) => Math.max(0, u - 1));
    } catch { /* keep as is */ }
  }
  async function markAll() {
    try {
      await api('/api/v1/notifications/read-all', { method: 'POST', body: '{}' });
      setItems((xs) => xs.map((x) => ({ ...x, readAt: x.readAt ?? new Date().toISOString(), isRead: true })));
      setUnread(0);
    } catch { /* keep as is */ }
  }

  return (
    <div className="relative" ref={ref}>
      <button type="button" aria-label={`${t('common.notifications')} (${unread})`} aria-expanded={open}
        onClick={() => { setOpen(!open); if (!open) void load(); }}
        className="relative grid min-h-11 min-w-11 place-items-center rounded-lg hover:bg-surface">
        <Bell size={20} aria-hidden />
        {unread > 0 && <span className="absolute end-0 top-0 grid size-5 place-items-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground"><bdi dir="ltr">{unread}</bdi></span>}
      </button>
      {open && (
        <div className="absolute end-0 top-full z-30 mt-2 w-[min(22rem,90vw)] rounded-2xl border border-border bg-surface shadow-xl" role="region" aria-label={t('common.notifications')}>
          <div className="flex items-center gap-2 border-b border-border px-4 py-2">
            <p className="font-bold">{t('common.notifications')}</p>
            {unread > 0 && <button type="button" onClick={() => void markAll()} className="ms-auto inline-flex min-h-11 items-center text-sm font-semibold text-primary-text">{t('common.markAllRead')}</button>}
          </div>
          <div className="max-h-96 overflow-y-auto">
            {state === 'loading' ? <p className="p-4 text-sm text-muted">{t('common.loading')}</p>
              : state === 'error' ? <p className="p-4 text-sm font-semibold text-danger-text">{t('common.error')} <button type="button" className="underline" onClick={() => void load()}>{t('common.retry')}</button></p>
              : items.length === 0 ? <p className="p-4 text-sm text-muted">{t('common.noNotifications')}</p>
              : items.map((n) => {
                const read = Boolean(n.readAt || n.isRead);
                return (
                  <button key={n.id} type="button" onClick={() => void markRead(n)}
                    className={cn('block w-full border-b border-border px-4 py-3 text-start last:border-0 hover:bg-background', !read && 'bg-primary/5')}>
                    <span className={cn('block text-sm', !read && 'font-bold')}>{n.title ?? n.message ?? n.body ?? ''}</span>
                    {n.title && (n.message ?? n.body) && <span className="block text-sm text-muted">{n.message ?? n.body}</span>}
                    <span className="mt-1 block text-xs text-muted"><bdi dir="ltr">{formatDateTime(n.createdAt)}</bdi></span>
                  </button>
                );
              })}
          </div>
        </div>
      )}
    </div>
  );
}

export function DashboardShell({ role, menu, children }: { role: CurrentUser['role']; menu: MenuItem[]; children: ReactNode }) {
  const { t } = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    api<{ user: CurrentUser }>('/api/v1/auth/me')
      .then(({ user }) => { if (user.role !== role) { router.replace('/unauthorized'); return; } setUser(user); })
      .catch(() => router.replace('/login'));
  }, [role, router]);

  async function logout() {
    await api('/api/v1/auth/logout', { method: 'POST', body: '{}' }).catch(() => undefined);
    router.replace('/login');
  }
  if (!user) return <main className="dash mx-auto min-h-screen max-w-4xl p-6"><LoadingState /></main>;

  const sidebar = (
    <div className="flex h-full flex-col overflow-y-auto bg-charcoal text-white">
      <div className="relative overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/hero.jpg" alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover opacity-40" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#171a21] to-transparent" aria-hidden />
      <Link href="/" className="relative flex min-h-11 items-center gap-2 px-5 pb-8 pt-6 font-extrabold tracking-wide">
        <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground"><Dumbbell size={20} aria-hidden /></span>
        <bdi dir="ltr">IRON<span className="text-[#ff6b1a]">HOUSE</span></bdi>
      </Link>
      </div>
      <nav className="grid gap-1 px-3" aria-label={t('common.dashboard')}>
        {menu.map((item) => (
          <Link key={item.href} href={item.href} onClick={() => setOpen(false)}
            aria-current={pathname === item.href ? 'page' : undefined}
            className={cn('flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-white/80 hover:bg-white/10 hover:text-white',
              pathname === item.href && 'bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground')}>
            {item.labelKey ? t(item.labelKey) : item.label}
          </Link>
        ))}
      </nav>
      <div className="mt-auto border-t border-white/10 p-4 text-sm">
        <p className="font-bold">{user.name}</p>
        <p className="text-white/60">{enumText(t, user.role)}</p>
        <button onClick={logout} className="mt-2 inline-flex min-h-11 items-center gap-2 font-semibold text-white/80 hover:text-white">
          <LogOut size={16} aria-hidden /> {t('common.signOut')}
        </button>
      </div>
    </div>
  );

  return (
    <div className="dash min-h-screen lg:grid lg:grid-cols-[260px_1fr]">
      <aside className="sticky top-0 hidden h-screen lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 start-0 w-72">
            <button className="absolute end-2 top-3 grid min-h-11 min-w-11 place-items-center text-white" onClick={() => setOpen(false)} aria-label={t('nav.closeMenu')}><X aria-hidden /></button>
            {sidebar}
          </aside>
        </div>
      )}
      <div className="min-w-0">
        <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-background/90 px-4 py-2 backdrop-blur">
          <button className="grid min-h-11 min-w-11 place-items-center rounded-lg hover:bg-surface lg:hidden" onClick={() => setOpen(true)} aria-label={t('nav.menu')}><Menu aria-hidden /></button>
          <span className="font-bold">{t('common.dashboard')}</span>
          <div className="ms-auto flex items-center gap-1">
            <NotificationBell />
            <LanguageToggle />
            <ThemeToggle />
          </div>
        </header>
        <main className="dash-main"><div className="mx-auto max-w-6xl p-4 sm:p-6">{children}</div></main>
      </div>
    </div>
  );
}
