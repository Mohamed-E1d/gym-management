'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { formatTime } from '@/lib/format';
import { Input, Label } from './ui/input';
import { cn } from '@/lib/utils';

function todayPlus(days: number) {
  const d = new Date(); d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

// اختيار ميعاد من مواعيد المدرب المتاحة فعلًا، مش كتابة تاريخ ووقت يدوي
export function SlotPicker({ trainerId, value, onChange }: {
  trainerId: string; value: string; onChange: (startAt: string) => void;
}) {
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
        <Label htmlFor="slot-date">Day</Label>
        <Input id="slot-date" type="date" min={todayPlus(0)} value={date}
          onChange={(e) => { setDate(e.target.value); onChange(''); }} />
      </div>
      {state === 'loading' ? <p className="text-sm text-muted" aria-busy="true">Checking your coach's available times…</p>
        : state === 'error' ? <p role="alert" className="text-sm font-semibold text-danger-text">Couldn't load available times. Try another day.</p>
        : slots.length === 0 ? <p className="text-sm text-muted">No free times that day. Try the next one.</p>
        : (
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Available times">
            {slots.map((slot, i) => {
              const startAt = typeof slot === 'string' ? slot : slot.startAt ?? slot.start ?? slot.time;
              const available = typeof slot === 'string' ? true : slot.available !== false && slot.isAvailable !== false && !slot.booked;
              const selected = value === startAt;
              return (
                <button key={`${startAt}-${i}`} type="button" role="radio" aria-checked={selected} disabled={!available}
                  onClick={() => onChange(startAt)}
                  className={cn('min-h-11 rounded-lg border px-4 font-semibold tabular-nums disabled:cursor-not-allowed disabled:opacity-40',
                    selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-surface hover:border-primary')}>
                  {formatTime(startAt)}
                </button>
              );
            })}
          </div>
        )}
    </div>
  );
}
