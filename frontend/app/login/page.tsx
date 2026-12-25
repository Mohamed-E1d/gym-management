'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { api, ApiClientError, type CurrentUser } from '@/lib/api';
import { useLocale } from '@/lib/i18n';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { PublicNav } from '@/components/public-nav';

const DEMO_EMAILS = ['admin@ironhouse.local', 'trainer@ironhouse.local', 'member@ironhouse.local'];

export default function LoginPage() {
  const { t } = useLocale();
  const router = useRouter();
  const [email, setEmail] = useState('admin@ironhouse.local');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      const { user } = await api<{ user: CurrentUser }>('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      router.replace(
        user.role === 'ADMIN' ? '/admin' : user.role === 'TRAINER' ? '/trainer' : '/member',
      );
    } catch (err) {
      // رسائل الباك إنجليزية؛ بنترجم حسب كود الخطأ مش بنعرض نصها خام.
      const code = err instanceof ApiClientError ? err.code : '';
      setError(
        code === 'INVALID_CREDENTIALS' ? t('auth.invalidCredentials')
          : code === 'FORBIDDEN' ? t('auth.accountSuspended')
            : code === 'RATE_LIMITED' ? t('auth.rateLimited')
              : t('auth.loginFailed'),
      );
      setPending(false);
    }
  }

  return (
    <>
      <PublicNav />
      <main className="mx-auto max-w-md px-4 py-16">
        <Card>
          <h1 className="text-3xl font-extrabold">{t('auth.welcomeBack')}</h1>
          <p className="mb-6 mt-1 text-muted">{t('auth.loginText')}</p>
          <form onSubmit={onSubmit} className="grid gap-4">
            <div>
              <Label htmlFor="email">{t('auth.email')}</Label>
              <Input id="email" type="email" dir="ltr" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="password">{t('auth.password')}</Label>
              <Input id="password" type="password" dir="ltr" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            {error && <p role="alert" className="rounded-lg bg-danger/10 p-3 text-sm font-semibold text-danger-text">{error}</p>}
            <Button type="submit" disabled={pending}>
              {pending ? t('auth.loginPending') : t('auth.signIn')}
            </Button>
          </form>
          <p className="mt-2 flex flex-wrap items-center gap-x-4 text-sm">
            <Link href="/forgot-password" className="inline-flex min-h-11 items-center font-semibold text-primary-text">{t('auth.forgotPassword')}</Link>
            <Link href="/signup" className="inline-flex min-h-11 items-center font-semibold text-primary-text">
              {t('auth.noAccount')} {t('auth.createAccount')}
            </Link>
          </p>
          <p className="mt-4 rounded-lg bg-background p-3 text-sm text-muted">
            {t('auth.demoAccounts')} <strong><bdi dir="ltr">Demo123!</bdi></strong>
            <span className="mt-1 block">
              {DEMO_EMAILS.map((demo, i) => (
                <span key={demo}>{i > 0 && ' · '}<bdi dir="ltr">{demo}</bdi></span>
              ))}
            </span>
          </p>
        </Card>
      </main>
    </>
  );
}
