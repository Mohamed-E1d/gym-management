'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { formatTime } from '@/lib/format';
import { Input, Label } from './ui/input';
import { cn } from '@/lib/utils';
import { useLocale } from '@/lib/i18n';

function todayPlus(days: number) {
  const d = new Date(); d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

// اختيار ميعاد من مواعيد المدرب المتاحة فعلًا، مش كتابة تاريخ ووقت يدوي
export function SlotPicker({ trainerId, value, onChange }: {
  trainerId: string; value: string; onChange: (startAt: string) => void;
}) {
  const { t } = useLocale();
  const [date, setDate] = useState(todayPlus(1));
  const [slots, setSlots] = useState<any[]>([]);
  const [state, setState] = useState<'loading' | 'idle' | 'error'>('loading');

  useEffect(() => {
    if (!trainerId) { setSlots([]); setState('idle'); return; }
    let cancelled = false;
    setState('loading');
    api<any>(`/api/v1/member/pt/trainers/${trainerId}/slots?date=${date}`)
      .then((d) => { if (!cancelled) { setSlots(d.data ?? d.slots ?? []); setState('idle'); } })
      .catch(() => { if (!cancelled) { setSlots([]); setState('error'); } });
    return () => { cancelled = true; };
  }, [trainerId, date]);

  return (
    <div className="grid gap-3">
      <div>
        <Label htmlFor="slot-date">{t('app.day_03727a')}</Label>
        <Input id="slot-date" type="date" min={todayPlus(0)} value={date}
          onChange={(e) => { setDate(e.target.value); onChange(''); }} />
      </div>
      {state === 'loading' ? <p className="text-sm text-muted" aria-busy="true">{t('app.checking_your_coach_s_available_581e47')}</p>
        : state === 'error' ? <p role="alert" className="text-sm font-semibold text-danger-text">{t('app.couldn_t_load_available_times_4eb976')}</p>
        : slots.length === 0 ? <p className="text-sm text-muted">{t('app.no_free_times_that_day_c58efc')}</p>
        : (
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('app.available_times_05dd00')}>
            {slots.map((slot, i) => {
              const startAt = typeof slot === 'string' ? slot : slot.startAt ?? slot.start ?? slot.time;
              const available = typeof slot === 'string' ? true : slot.available !== false && slot.isAvailable !== false && !slot.booked;
              const selected = value === startAt;
              return (
                <button key={`${startAt}-${i}`} type="button" role="radio" aria-checked={selected} disabled={!available}
                  onClick={() => onChange(startAt)}
                  className={cn('min-h-11 rounded-lg border px-4 font-semibold tabular-nums disabled:cursor-not-allowed disabled:opacity-40',
                    selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-surface hover:border-primary')}>
                  {<bdi dir="ltr">{formatTime(startAt)}</bdi>}
                </button>
              );
            })}
          </div>
        )}
    </div>
  );
}
