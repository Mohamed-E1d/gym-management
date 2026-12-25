'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { ErrorState, LoadingState } from '@/components/states';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { formatMoney } from '@/lib/format';

type Profile = {
  specialization?: string;
  bio?: string;
  certifications?: string;
  sessionPrice: string;
  commissionRate: string;
  user: { name: string; email: string };
};

export default function TrainerProfilePage() {
  const { data, error, loading, reload } = useApi<{ data: Profile }>('/api/v1/trainer/profile');
  const [form, setForm] = useState({ specialization: '', bio: '', certifications: '' });
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (data) {
      setForm({
        specialization: data.data.specialization || '',
        bio: data.data.bio || '',
        certifications: data.data.certifications || '',
      });
    }
  }, [data]);

  if (loading || !data) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      await api('/api/v1/trainer/profile', { method: 'PATCH', body: JSON.stringify(form) });
      setMessage('Profile saved.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Save failed');
    }
  }

  return (
    <section className="max-w-xl">
      <h1 className="mb-5 text-2xl font-extrabold">My profile</h1>
      <Card>
        <p className="font-bold">{data.data.user.name}</p>
        <p className="mb-4 text-sm text-muted">
          {data.data.user.email} · Session price {formatMoney(data.data.sessionPrice)} ·
          Commission {Number(data.data.commissionRate)}% (set by admin)
        </p>
        <form onSubmit={onSubmit} className="grid gap-4">
          <div>
            <Label htmlFor="specialization">Specialization</Label>
            <Input id="specialization" value={form.specialization} onChange={(e) => setForm({ ...form, specialization: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="bio">Bio</Label>
            <Input id="bio" value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="certifications">Certifications</Label>
            <Input id="certifications" value={form.certifications} onChange={(e) => setForm({ ...form, certifications: e.target.value })} />
          </div>
          {message && <p className="text-sm font-semibold">{message}</p>}
          <Button type="submit">Save profile</Button>
        </form>
      </Card>
    </section>
  );
}
