'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { api, type CurrentUser } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { PublicNav } from '@/components/public-nav';

export default function LoginPage() {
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
      setError(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <PublicNav />
      <main className="mx-auto max-w-md px-4 py-16">
        <Card>
          <h1 className="text-3xl font-extrabold">Welcome back</h1>
          <p className="mb-6 mt-1 text-muted">Sign in to your IRON HOUSE account.</p>
          <form onSubmit={onSubmit} className="grid gap-4">
            <div>
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="password">Password</Label>
              <Input id="password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            {error && <p className="rounded-lg bg-danger/10 p-3 text-sm font-semibold text-danger-text">{error}</p>}
            <Button type="submit" disabled={pending}>
              {pending ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>
          <p className="mt-2 flex flex-wrap items-center gap-x-4 text-sm">
            <Link href="/forgot-password" className="inline-flex min-h-11 items-center font-semibold text-primary-text">Forgot password?</Link>
            <Link href="/signup" className="inline-flex min-h-11 items-center font-semibold text-primary-text">New here? Create an account</Link>
          </p>
          <p className="mt-4 rounded-lg bg-background p-3 text-sm text-muted">
            Demo accounts (password <strong>Demo123!</strong>): admin@ironhouse.local,
            trainer@ironhouse.local, member@ironhouse.local
          </p>
        </Card>
      </main>
    </>
  );
}
