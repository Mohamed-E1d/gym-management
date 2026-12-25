'use client';

import { useState, type FormEvent } from 'react';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { PublicNav } from '@/components/public-nav';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [done, setDone] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    await api('/api/v1/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }).catch(() => undefined);
    setDone(true);
  }

  return (
    <>
      <PublicNav />
      <main className="mx-auto max-w-md px-4 py-16">
        <Card>
          <h1 className="text-3xl font-extrabold">Forgot password</h1>
          {done ? (
            <p className="mt-4 text-muted">
              If that email is registered, a reset link is on its way. It expires in 30 minutes.
            </p>
          ) : (
            <form onSubmit={onSubmit} className="mt-6 grid gap-4">
              <div>
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <Button type="submit">Send reset link</Button>
            </form>
          )}
        </Card>
      </main>
    </>
  );
}
