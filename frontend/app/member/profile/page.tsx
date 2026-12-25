'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { ErrorState, LoadingState } from '@/components/states';
import { api, type CurrentUser } from '@/lib/api';
import { useApi } from '@/lib/use-api';

export default function MemberProfilePage() {
  const { data, error, loading, reload } = useApi<{ data: CurrentUser & { phone?: string } }>(
    '/api/v1/member/profile',
  );
  const [form, setForm] = useState({ name: '', phone: '' });
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (data) setForm({ name: data.data.name, phone: data.data.phone || '' });
  }, [data]);

  if (loading || !data) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      await api('/api/v1/member/profile', { method: 'PATCH', body: JSON.stringify(form) });
      setMessage('Profile saved.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Save failed');
    }
  }

  return (
    <section className="max-w-xl">
      <h1 className="mb-5 text-2xl font-extrabold">My profile</h1>
      <Card>
        <p className="mb-4 text-sm text-muted">{data.data.email}</p>
        <form onSubmit={onSubmit} className="grid gap-4">
          <div>
            <Label htmlFor="name">Name</Label>
            <Input id="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="phone">Phone</Label>
            <Input id="phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          {message && <p className="text-sm font-semibold">{message}</p>}
          <Button type="submit">Save profile</Button>
        </form>
      </Card>
    </section>
  );
}
