'use client';

import { useEffect, useRef, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { Input } from './ui/input';
import { useLocale } from '@/lib/i18n';

// خانة تاريخ بصيغة DD/MM/YYYY دايمًا. الـinput الأصلي type=date بيعرض
// الصيغة حسب لغة المتصفح (mm/dd/yyyy عند ناس كتير) ومفيش طريقة نفرض
// بيها الترتيب، فالكتابة هنا نصية بالصيغة المطلوبة، والقيمة اللي بتطلع
// للبره ISO (YYYY-MM-DD) زي ما الـAPI متوقع. زرار التقويم بيفتح منتقي
// المتصفح الأصلي للي عايز يختار بدل ما يكتب.
function isoToDisplay(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

function displayToIso(text: string): string {
  const m = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return '';
  const [, dd, mm, yyyy] = m;
  const d = new Date(Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd)));
  const valid =
    d.getUTCFullYear() === Number(yyyy) &&
    d.getUTCMonth() === Number(mm) - 1 &&
    d.getUTCDate() === Number(dd);
  return valid ? `${yyyy}-${mm}-${dd}` : '';
}

function mask(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export function DateField({
  id, value, onChange, min,
}: {
  id?: string;
  /** ISO YYYY-MM-DD أو فاضي */
  value: string;
  onChange: (iso: string) => void;
  /** ISO YYYY-MM-DD */
  min?: string;
}) {
  const { locale } = useLocale();
  const [text, setText] = useState(() => isoToDisplay(value));
  const pickerRef = useRef<HTMLInputElement>(null);
  const lastEmitted = useRef(value);

  // مزامنة لما القيمة تتغير من بره (بريست/مسح) من غير ما نمسح كتابة جارية:
  // التغيير اللي إحنا بعتنا بيه onChange مش بيرجع يمسح النص.
  useEffect(() => {
    if (value !== lastEmitted.current) {
      lastEmitted.current = value;
      setText(isoToDisplay(value));
    }
  }, [value]);

  function emit(isoValue: string) {
    lastEmitted.current = isoValue;
    onChange(isoValue);
  }

  const iso = displayToIso(text);
  const invalid = text.length === 10 && (!iso || (min !== undefined && iso < min));

  function handleText(raw: string) {
    const next = mask(raw);
    setText(next);
    const parsed = displayToIso(next);
    emit(parsed && (!min || parsed >= min) ? parsed : '');
  }

  return (
    <div className="relative">
      <Input
        id={id}
        type="text"
        dir="ltr"
        inputMode="numeric"
        autoComplete="off"
        placeholder="DD/MM/YYYY"
        aria-invalid={invalid || undefined}
        className={`pe-11 tabular-nums ${invalid ? 'border-danger' : ''}`}
        value={text}
        onChange={(e) => handleText(e.target.value)}
        onBlur={() => { if (!iso) setText(isoToDisplay(value)); }}
      />
      <button
        type="button"
        aria-label={locale === 'ar' ? 'اختر من التقويم' : 'Pick from calendar'}
        className="absolute end-0 top-0 inline-flex min-h-11 min-w-11 items-center justify-center text-muted hover:text-foreground"
        onClick={() => {
          const picker = pickerRef.current;
          if (!picker) return;
          try { picker.showPicker(); } catch { picker.focus(); picker.click(); }
        }}
      >
        <CalendarDays size={18} aria-hidden />
      </button>
      <input
        ref={pickerRef}
        type="date"
        lang="en-GB"
        tabIndex={-1}
        aria-hidden
        className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
        value={value}
        min={min}
        onChange={(e) => { setText(isoToDisplay(e.target.value)); emit(e.target.value); }}
      />
    </div>
  );
}
