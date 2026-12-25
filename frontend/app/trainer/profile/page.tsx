'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { ErrorState, LoadingState } from '@/components/states';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { formatMoney } from '@/lib/format';
import { useLocale } from '@/lib/i18n';
import { errorText } from '@/components/display';

type Profile = {
  specialization?: string;
  bio?: string;
  certifications?: string;
  sessionPrice: string;
  commissionRate: string;
  user: { name: string; email: string };
};

export default function TrainerProfilePage() {
  const { locale, t } = useLocale();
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
      setMessage(t('app.profile_saved_748f2c'));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : t('app.save_failed_e32a4e'));
    }
  }

  return (
    <section className="max-w-xl">
      <h1 className="mb-5 text-2xl font-extrabold">{t('app.my_profile_8746c2')}</h1>
      <Card>
        <p className="font-bold">{data.data.user.name}</p>
        <p className="mb-4 text-sm text-muted">
          <bdi dir="ltr">{data.data.user.email}</bdi> {' '}{t('app.session_price_2258f5')}{' '}<bdi dir="ltr">{formatMoney(data.data.sessionPrice)}</bdi>{' '}{t('app.commission_2e35e3')}{' '}{Number(data.data.commissionRate)}{t('app.set_by_admin_49ed45')}</p>
        <form onSubmit={onSubmit} className="grid gap-4">
          <div>
            <Label htmlFor="specialization">{t('app.specialization_ab4485')}</Label>
            <Input id="specialization" value={form.specialization} onChange={(e) => setForm({ ...form, specialization: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="bio">{t('app.bio_713a01')}</Label>
            <Input id="bio" value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="certifications">{t('app.certifications_13e637')}</Label>
            <Input id="certifications" value={form.certifications} onChange={(e) => setForm({ ...form, certifications: e.target.value })} />
          </div>
          {message && <p className="text-sm font-semibold">{errorText(t, locale, message)}</p>}
          <Button type="submit">{t('app.save_profile_5d3d95')}</Button>
        </form>
      </Card>
    </section>
  );
}
