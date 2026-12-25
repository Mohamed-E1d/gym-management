'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { ErrorState, LoadingState } from '@/components/states';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { WEEKDAYS_AR, WEEKDAYS_EN } from '@/lib/format';
import { useLocale } from '@/lib/i18n';
import { errorText } from '@/components/display';

type Window = { weekday: number; startTime: string; endTime: string };

export default function AvailabilityPage() {
  const { locale, t } = useLocale();
  const days = locale === 'ar' ? WEEKDAYS_AR : WEEKDAYS_EN;
  const { data, error, loading, reload } = useApi<{ data: Window[] }>('/api/v1/trainer/availability');
  const [windows, setWindows] = useState<Window[]>([]);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (data) setWindows(data.data);
  }, [data]);

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      await api('/api/v1/trainer/availability', {
        method: 'PUT',
        body: JSON.stringify({ windows }),
      });
      setMessage(t('app.availability_saved_ae413c'));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : t('app.save_failed_e32a4e'));
    }
  }

  return (
    <section className="max-w-2xl">
      <h1 className="mb-5 text-2xl font-extrabold">{t('app.my_availability_2bc37a')}</h1>
      <Card>
        <form onSubmit={onSubmit} className="grid gap-4">
          {days.map((day, weekday) => {
            const win = windows.find((w) => w.weekday === weekday);
            return (
              <div key={day} className="grid grid-cols-[110px_1fr_1fr] items-center gap-3">
                <span className="font-semibold">{day}</span>
                <Input
                  type="time"
                  aria-label={t('app.start_a3f1fa', { v0: day })}
                  value={win?.startTime || ''}
                  onChange={(e) =>
                    setWindows((prev) => [
                      ...prev.filter((w) => w.weekday !== weekday),
                      { weekday, startTime: e.target.value, endTime: win?.endTime || '22:00' },
                    ])
                  }
                />
                <Input
                  type="time"
                  aria-label={t('app.end_6dd0cf', { v0: day })}
                  value={win?.endTime || ''}
                  onChange={(e) =>
                    setWindows((prev) => [
                      ...prev.filter((w) => w.weekday !== weekday),
                      { weekday, startTime: win?.startTime || '10:00', endTime: e.target.value },
                    ])
                  }
                />
              </div>
            );
          })}
          <p className="text-sm text-muted">{t('app.leave_a_day_empty_to_9294c2')}</p>
          {message && <p className="text-sm font-semibold">{errorText(t, locale, message)}</p>}
          <Button type="submit">{t('app.save_availability_d86b5b')}</Button>
        </form>
      </Card>
    </section>
  );
}
