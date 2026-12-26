'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { formatDate, formatTime } from '@/lib/format';
import { Label } from './ui/input';
import { DateField } from './date-field';
import { cn } from '@/lib/utils';
import { useLocale } from '@/lib/i18n';
import { dashError, useTxt } from './dashboard-shared';

function todayPlus(days: number) {
  const d = new Date(); d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

// اختيار ميعاد من مواعيد المدرب المتاحة فعلًا، مش كتابة تاريخ ووقت يدوي.
// شكل الرد من الباك: { data: { date, slots: [{ startAt, endAt, ... }] } }
// — قبل كده كنا بنقرأ data نفسها كأنها المصفوفة فالصفحة كانت بتقع بـerror.
function extractSlots(payload: any): string[] {
  const raw =
    payload?.data?.slots ?? payload?.slots ?? payload?.data ?? payload;
  if (!Array.isArray(raw)) return [];
  const starts = raw
    .map((slot: any) => {
      if (typeof slot === 'string') return slot;
      if (!slot || typeof slot !== 'object') return '';
      if (slot.available === false || slot.isAvailable === false || slot.booked) return '';
      return slot.startAt ?? slot.start ?? slot.time ?? '';
    })
    .filter((s: string) => s && !Number.isNaN(new Date(s).getTime()) && new Date(s) > new Date());
  return [...new Set(starts)].sort();
}

export function SlotPicker({ trainerId, value, onChange }: {
  trainerId: string; value: string; onChange: (startAt: string) => void;
}) {
  const { locale, t } = useLocale();
  const x = useTxt();
  const [date, setDate] = useState(todayPlus(1));
  const [slots, setSlots] = useState<string[]>([]);
  const [state, setState] = useState<'loading' | 'idle' | 'error'>('loading');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!trainerId) { setSlots([]); setState('idle'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { setSlots([]); setState('idle'); return; }
    setState('loading');
    setError('');
    try {
      const d = await api<any>(`/api/v1/member/pt/trainers/${trainerId}/slots?date=${date}`);
      setSlots(extractSlots(d));
      setState('idle');
    } catch (err) {
      setSlots([]);
      setError(dashError(err, locale));
      setState('error');
    }
  }, [trainerId, date, locale]);

  useEffect(() => { void load(); }, [load]);

  const isFriday = /^\d{4}-\d{2}-\d{2}$/.test(date)
    && new Date(`${date}T12:00:00Z`).getUTCDay() === 5;

  return (
    <div className="grid gap-3">
      <div>
        <Label htmlFor="slot-date">{t('app.day_03727a')}</Label>
        <DateField id="slot-date" min={todayPlus(0)} value={date}
          onChange={(iso) => { setDate(iso); onChange(''); }} />
      </div>
      {!trainerId ? (
        <p className="text-sm text-muted">
          {x('اختار الباقة الأول وهنعرض مواعيد مدربها المتاحة.', 'Pick the package first and we will show its coach’s free times.')}
        </p>
      ) : state === 'loading' ? (
        <p className="text-sm text-muted" aria-busy="true">{t('app.checking_your_coach_s_available_581e47')}</p>
      ) : state === 'error' ? (
        <div role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm font-semibold text-danger-text">
          <p>{error || t('app.couldn_t_load_available_times_4eb976')}</p>
          <button type="button" className="mt-1 min-h-11 font-bold underline" onClick={() => void load()}>
            {x('حاول تاني', 'Try again')}
          </button>
        </div>
      ) : slots.length === 0 ? (
        <p className="text-sm text-muted">
          {isFriday
            ? x('مفيش مواعيد فاضية يوم الجمعة ده (ساعات الجمعة أقصر) — جرّب يوم تاني.', 'No free times this Friday (Friday hours are shorter) — try another day.')
            : t('app.no_free_times_that_day_c58efc')}
        </p>
      ) : (
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('app.available_times_05dd00')}>
          {slots.map((startAt) => {
            const selected = value === startAt;
            return (
              <button key={startAt} type="button" role="radio" aria-checked={selected}
                onClick={() => onChange(startAt)}
                className={cn('min-h-11 rounded-lg border px-4 font-semibold tabular-nums',
                  selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-surface hover:border-primary')}>
                <bdi dir="ltr">{formatTime(startAt)}</bdi>
              </button>
            );
          })}
        </div>
      )}
      {value && (
        <p className="text-sm font-semibold text-success-text">
          {x('اخترت', 'Selected')}: <bdi dir="ltr">{formatDate(value)} · {formatTime(value)}</bdi>
        </p>
      )}
    </div>
  );
}
