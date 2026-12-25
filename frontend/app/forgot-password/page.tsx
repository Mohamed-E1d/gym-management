'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { api, ApiClientError } from '@/lib/api';
import { useLocale } from '@/lib/i18n';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { GYM_WHATSAPP, PublicNav } from '@/components/public-nav';

export default function ForgotPasswordPage() {
  const { t } = useLocale();
  const [email, setEmail] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [deliveryStatus, setDeliveryStatus] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      const res = await api<{ ok?: boolean; emailSent?: boolean; emailDelivery?: { status?: string } }>('/api/v1/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      if (!res?.ok) throw new Error('not-ok');
      setDeliveryStatus(res.emailDelivery?.status ?? (res.emailSent ? 'SENT' : 'UNKNOWN'));
    } catch (err) {
      const code = err instanceof ApiClientError ? err.code : '';
      setError(code === 'RATE_LIMITED' ? t('auth.rateLimited') : t('auth.forgotFailed'));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <PublicNav />
      <main className="mx-auto max-w-md px-4 py-16">
        <Card>
          <h1 className="text-3xl font-extrabold">{t('auth.forgotTitle')}</h1>
          {deliveryStatus ? (
            <div className="mt-4 grid gap-4">
              <p className="font-bold">{t('auth.forgotReceivedTitle')}</p>
              <p role="status" className="rounded-lg bg-warning/10 p-3 text-sm leading-relaxed text-warning-text">
                {t(deliveryStatus === 'SENT' ? 'auth.forgotSent' : deliveryStatus === 'FAILED' ? 'auth.forgotFailedDelivery' : deliveryStatus === 'QUEUED_NO_PROVIDER' || deliveryStatus === 'NOT_SENT' ? 'auth.forgotNotSent' : 'auth.forgotUnknown')}
              </p>
              <div className="flex flex-wrap items-center gap-x-4 text-sm">
                <a href={GYM_WHATSAPP} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-semibold text-primary-text">
                  {t('footer.whatsapp')}
                </a>
                <Link href="/login" className="inline-flex min-h-11 items-center font-semibold text-primary-text">
                  {t('auth.backToLogin')}
                </Link>
              </div>
            </div>
          ) : (
            <>
              <p className="mb-6 mt-1 leading-relaxed text-muted">{t('auth.forgotText')}</p>
              <form onSubmit={onSubmit} className="grid gap-4">
                <div>
                  <Label htmlFor="email">{t('auth.email')}</Label>
                  <Input id="email" type="email" dir="ltr" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>
                {error && <p role="alert" className="rounded-lg bg-danger/10 p-3 text-sm font-semibold text-danger-text">{error}</p>}
                <Button type="submit" disabled={pending}>
                  {pending ? t('auth.forgotPending') : t('auth.forgotSubmit')}
                </Button>
              </form>
              <p className="mt-2 text-sm">
                <Link href="/login" className="inline-flex min-h-11 items-center font-semibold text-primary-text">
                  {t('auth.backToLogin')}
                </Link>
              </p>
            </>
          )}
        </Card>
      </main>
    </>
  );
}
