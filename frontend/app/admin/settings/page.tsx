'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { ErrorState, LoadingState } from '@/components/states';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { useLocale } from '@/lib/i18n';
import { errorText } from '@/components/display';

type Settings = {
  gymName: string;
  currency: string;
  defaultCommissionRate: string;
  cancellationWindowHours: number;
};

export default function SettingsPage() {
  const { locale, t } = useLocale();
  const { data, error, loading, reload } = useApi<{ data: Settings }>('/api/v1/admin/settings');
  const [form, setForm] = useState<Settings | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (data) setForm(data.data);
  }, [data]);

  if (loading || !form) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      await api('/api/v1/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          gymName: form!.gymName,
          currency: form!.currency,
          defaultCommissionRate: Number(form!.defaultCommissionRate),
          cancellationWindowHours: Number(form!.cancellationWindowHours),
        }),
      });
      setMessage(t('app.settings_saved_9a7e58'));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : t('app.save_failed_e32a4e'));
    }
  }

  return (
    <section className="max-w-xl">
      <h1 className="mb-5 text-2xl font-extrabold">{t('app.settings_f4f707')}</h1>
      <Card>
        <form onSubmit={onSubmit} className="grid gap-4">
          <div>
            <Label htmlFor="gymName">{t('app.gym_name_2d6995')}</Label>
            <Input id="gymName" value={form.gymName} onChange={(e) => setForm({ ...form, gymName: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="currency">{t('app.currency_386c33')}</Label>
            <Input id="currency" dir="ltr" className="text-start" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="commission">{t('app.default_trainer_commission_9d6420')}</Label>
            <Input id="commission" type="number" min={0} max={100} value={form.defaultCommissionRate} onChange={(e) => setForm({ ...form, defaultCommissionRate: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="window">{t('app.cancellation_window_hours_492c0d')}</Label>
            <Input id="window" type="number" min={1} value={form.cancellationWindowHours} onChange={(e) => setForm({ ...form, cancellationWindowHours: Number(e.target.value) })} />
          </div>
          {message && <p className="text-sm font-semibold">{errorText(t, locale, message)}</p>}
          <Button type="submit">{t('app.save_settings_d4dccb')}</Button>
        </form>
      </Card>
    </section>
  );
}
