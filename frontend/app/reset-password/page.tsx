'use client';

import Link from 'next/link';
import { Suspense, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, ApiClientError } from '@/lib/api';
import { useLocale } from '@/lib/i18n';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { LoadingState } from '@/components/states';
import { PublicNav } from '@/components/public-nav';

function ResetForm() {
  const { t } = useLocale();
  const router = useRouter();
  const token = useSearchParams().get('token') || '';
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      await api('/api/v1/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, password }),
      });
      setDone(true);
      router.replace('/login');
    } catch (err) {
      const code = err instanceof ApiClientError ? err.code : '';
      setError(code === 'RESET_TOKEN_INVALID' ? t('auth.resetInvalid') : t('auth.resetFailed'));
      setPending(false);
    }
  }

  if (!token) {
    return (
      <div className="mt-6 grid gap-4">
        <p role="alert" className="rounded-lg bg-danger/10 p-3 text-sm font-semibold leading-relaxed text-danger-text">
          {t('auth.resetMissingToken')}
        </p>
        <p className="text-sm">
          <Link href="/forgot-password" className="inline-flex min-h-11 items-center font-semibold text-primary-text">
            {t('auth.forgotPassword')}
          </Link>
        </p>
      </div>
    );
  }
  if (done) {
    return <p role="status" className="mt-6 rounded-lg bg-success/10 p-3 text-sm font-semibold text-success-text">{t('auth.resetSuccess')}</p>;
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 grid gap-4">
      <div>
        <Label htmlFor="password">{t('auth.newPassword')}</Label>
        <Input
          id="password" type="password" dir="ltr" autoComplete="new-password"
          required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)}
          aria-describedby="password-hint"
        />
        <p id="password-hint" className="mt-1 text-sm text-muted">{t('auth.passwordHint')}</p>
      </div>
      {error && <p role="alert" className="rounded-lg bg-danger/10 p-3 text-sm font-semibold leading-relaxed text-danger-text">{error}</p>}
      <Button type="submit" disabled={pending}>
        {pending ? t('auth.resetPending') : t('auth.resetSubmit')}
      </Button>
    </form>
  );
}

export default function ResetPasswordPage() {
  const { t } = useLocale();
  return (
    <>
      <PublicNav />
      <main className="mx-auto max-w-md px-4 py-16">
        <Card>
          <h1 className="text-3xl font-extrabold">{t('auth.resetTitle')}</h1>
          <p className="mt-1 text-muted">{t('auth.resetText')}</p>
          <Suspense fallback={<div className="mt-6"><LoadingState /></div>}>
            <ResetForm />
          </Suspense>
        </Card>
      </main>
    </>
  );
}
