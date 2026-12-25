'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { ErrorState, LoadingState } from '@/components/states';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';

type Window = { weekday: number; startTime: string; endTime: string };
const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function AvailabilityPage() {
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
      setMessage('Availability saved.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Save failed');
    }
  }

  return (
    <section className="max-w-2xl">
      <h1 className="mb-5 text-2xl font-extrabold">My availability</h1>
      <Card>
        <form onSubmit={onSubmit} className="grid gap-4">
          {days.map((day, weekday) => {
            const win = windows.find((w) => w.weekday === weekday);
            return (
              <div key={day} className="grid grid-cols-[110px_1fr_1fr] items-center gap-3">
                <span className="font-semibold">{day}</span>
                <Input
                  type="time"
                  aria-label={`${day} start`}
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
                  aria-label={`${day} end`}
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
          <p className="text-sm text-muted">Leave a day empty to mark it off. Times are Africa/Cairo.</p>
          {message && <p className="text-sm font-semibold">{message}</p>}
          <Button type="submit">Save availability</Button>
        </form>
      </Card>
    </section>
  );
}
