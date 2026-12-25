'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { ErrorState, LoadingState } from '@/components/states';
import { api, type CurrentUser } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { useLocale } from '@/lib/i18n';
import { errorText } from '@/components/display';

export default function MemberProfilePage() {
  const { locale, t } = useLocale();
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
      setMessage(t('app.profile_saved_748f2c'));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : t('app.save_failed_e32a4e'));
    }
  }

  return (
    <section className="max-w-xl">
      <h1 className="mb-5 text-2xl font-extrabold">{t('app.my_profile_8746c2')}</h1>
      <Card>
        <p className="mb-4 text-sm text-muted"><bdi dir="ltr">{data.data.email}</bdi></p>
        <form onSubmit={onSubmit} className="grid gap-4">
          <div>
            <Label htmlFor="name">{t('app.name_49ee30')}</Label>
            <Input id="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="phone">{t('app.phone_bcc254')}</Label>
            <Input id="phone" dir="ltr" className="text-start" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          {message && <p className="text-sm font-semibold">{errorText(t, locale, message)}</p>}
          <Button type="submit">{t('app.save_profile_5d3d95')}</Button>
        </form>
      </Card>
    </section>
  );
}
