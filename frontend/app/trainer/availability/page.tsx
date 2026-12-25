'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ErrorState, LoadingState } from '@/components/states';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { useLocale } from '@/lib/i18n';
import {
  AvailabilityEditor,
  Banner,
  dashError,
  useTxt,
  validateWindows,
  type AvailabilityWindow,
} from '@/components/dashboard-shared';

export default function AvailabilityPage() {
  const { locale, t } = useLocale();
  const x = useTxt();
  const { data, error, loading, reload } = useApi<{ data: AvailabilityWindow[] }>('/api/v1/trainer/availability');
  const [windows, setWindows] = useState<AvailabilityWindow[]>([]);
  const [message, setMessage] = useState('');
  const [messageTone, setMessageTone] = useState<'success' | 'danger'>('success');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data) setWindows(data.data);
  }, [data]);

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const invalid = validateWindows(windows, locale);
    if (invalid) { setMessageTone('danger'); setMessage(invalid); return; }
    setSaving(true);
    setMessage('');
    try {
      const res = await api<{ data: AvailabilityWindow[] }>('/api/v1/trainer/availability', {
        method: 'PUT',
        body: JSON.stringify({ windows }),
      });
      if (Array.isArray(res.data)) setWindows(res.data);
      setMessageTone('success');
      setMessage(windows.length === 0
        ? x('اتحفظت: مفيش أي مواعيد متاحة — الأعضاء مش هيقدروا يحجزوا معاك لحد ما تفعّل يوم.', 'Saved: no availability — members cannot book with you until you turn a day on.')
        : t('app.availability_saved_ae413c'));
    } catch (err) {
      setMessageTone('danger');
      setMessage(dashError(err, locale));
    } finally { setSaving(false); }
  }

  return (
    <section className="max-w-2xl">
      <h1 className="mb-2 text-2xl font-extrabold">{t('app.my_availability_2bc37a')}</h1>
      <p className="mb-5 text-muted">
        {x('دي المواعيد اللي الأعضاء يقدروا يحجزوا فيها حصص PT معاك. اليوم المقفول = إجازة ومفيش حجوزات فيه.',
          'These are the times members can book PT sessions with you. A day that is off means no bookings that day.')}
      </p>
      {message && <Banner tone={messageTone}>{message}</Banner>}
      <Card>
        <form onSubmit={onSubmit} className="grid gap-4">
          <AvailabilityEditor windows={windows} onChange={setWindows} />
          <Button type="submit" disabled={saving}>
            {saving ? x('بنحفظ…', 'Saving…') : t('app.save_availability_d86b5b')}
          </Button>
        </form>
      </Card>
    </section>
  );
}
