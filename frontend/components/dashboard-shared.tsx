'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
// مكوّنات ومساعدات مشتركة لشاشات الداشبورد بس (admin/member/trainer).
// النصوص الجديدة هنا ثنائية اللغة مباشرة عشان ما نلمسش ملفات الرسائل.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { api, ApiClientError } from '@/lib/api';
import { useLocale, type Locale } from '@/lib/i18n';
import { WEEKDAYS_AR, WEEKDAYS_EN } from '@/lib/format';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { cn } from '@/lib/utils';

export function useTxt() {
  const { locale } = useLocale();
  return (ar: string, en: string) => (locale === 'ar' ? ar : en);
}
export function txt(locale: Locale, ar: string, en: string) {
  return locale === 'ar' ? ar : en;
}

// رسائل رفض واضحة حسب كود الخطأ من الـAPI، بدل رسالة إنجليزية عامة.
// name اختياري: اسم العضو لو معروف عندنا (الباك مش بيرجّعه في الأخطاء).
export function dashError(err: unknown, locale: Locale, name?: string): string {
  const code = err instanceof ApiClientError ? err.code : '';
  const who = name ? `${name}: ` : '';
  const map: Record<string, [string, string]> = {
    // أكواد رفض الحضور المميزة (المتفق عليها مع الباك):
    // ALREADY_CHECKED_IN / MEMBER_SUSPENDED / MEMBERSHIP_EXPIRED / NO_MEMBERSHIP
    // — والبدائل تحتها لأي اسم قريب لحد ما الباك يثبّت الأكواد.
    MEMBERSHIP_EXPIRED: [
      `${who}العضوية منتهية — الدخول مرفوض لحد ما تتجدد وتتدفع من الاستقبال.`,
      `${who}membership expired — entry is refused until it is renewed and paid at reception.`,
    ],
    NO_MEMBERSHIP: [
      `${who}مفيش عضوية أصلًا — الدخول مرفوض لحد ما يتعمله اشتراك ويتدفع من الاستقبال.`,
      `${who}no membership at all — entry is refused until a membership is created and paid at reception.`,
    ],
    NO_ACTIVE_MEMBERSHIP: [
      `${who}مفيش عضوية شغالة — الدخول مرفوض لحد ما يتعمله اشتراك شغال ومدفوع من الاستقبال.`,
      `${who}no active membership — entry is refused until an active paid membership is set up at reception.`,
    ],
    MEMBERSHIP_NOT_FOUND: [
      `${who}مفيش عضوية للعضو ده — الدخول مرفوض لحد ما يتعمله اشتراك ويتدفع من الاستقبال.`,
      `${who}no membership found for this member — entry is refused until one is created and paid at reception.`,
    ],
    MEMBERSHIP_FROZEN: [
      `${who}العضوية متجمدة — الدخول مرفوض لحد فك التجميد.`,
      `${who}membership is frozen — entry is refused until it is unfrozen.`,
    ],
    MEMBERSHIP_CANCELLED: [
      `${who}العضوية ملغية — الدخول مرفوض لحد ما يتعمل اشتراك جديد ويتدفع.`,
      `${who}membership is cancelled — entry is refused until a new membership is created and paid.`,
    ],
    MEMBERSHIP_NOT_PAID: [
      `${who}العضوية لسه مش مدفوعة بالكامل — الدخول مرفوض لحد ما تتدفع.`,
      `${who}the membership is not fully paid yet — entry is refused until it is paid.`,
    ],
    MEMBERSHIP_PENDING_PAYMENT: [
      `${who}العضوية مستنية الدفع — الدخول مرفوض لحد ما تتدفع بالكامل.`,
      `${who}membership is awaiting payment — entry is refused until it is paid in full.`,
    ],
    ALREADY_CHECKED_IN: [
      `${who}العضو جوه بالفعل — مسجّل دخول ولسه ما خرجش، سجّل خروجه الأول.`,
      `${who}the member is already inside — checked in and not out yet; check them out first.`,
    ],
    DUPLICATE_SCAN_TOO_SOON: [
      `${who}الكود اتمسح من لحظات — العضو مسجّل بالفعل، استنى ثواني قبل أي مسح تاني.`,
      `${who}this code was just scanned — the member is already recorded; wait a few seconds before scanning again.`,
    ],
    ALREADY_INSIDE: [
      `${who}العضو جوه بالفعل — مسجّل دخول ولسه ما خرجش، سجّل خروجه الأول.`,
      `${who}the member is already inside — checked in and not out yet; check them out first.`,
    ],
    ACCOUNT_SUSPENDED: [
      `${who}حساب العضو موقوف — الدخول مرفوض لحد إعادة التفعيل من صفحة الأعضاء.`,
      `${who}the member account is suspended — entry is refused until reactivated from Members.`,
    ],
    INVALID_QR_TOKEN: [
      'الكود ده مش صالح أو مش بتاع عضو عندنا — اتأكد من الكود وحاول تاني.',
      'This code is not valid or does not belong to a member — check the code and try again.',
    ],
    QR_TOKEN_INVALID: [
      'الكود ده مش صالح أو مش بتاع عضو عندنا — اتأكد من الكود وحاول تاني.',
      'This code is not valid or does not belong to a member — check the code and try again.',
    ],
    INVALID_CODE: [
      'الكود ده مش صالح أو مش بتاع عضو عندنا — اتأكد من الكود وحاول تاني.',
      'This code is not valid or does not belong to a member — check the code and try again.',
    ],
    FORBIDDEN: [
      `${who}الحساب موقوف أو الإجراء مش مسموح — راجع حالة الحساب.`,
      `${who}the account is suspended or this action is not allowed — check the account status.`,
    ],
    NOT_FOUND: [
      `${who}مش لاقيين العضو/الكود ده — اتأكد من الكود أو اختار العضو من القائمة.`,
      `${who}member/code not found — check the code or pick the member from the list.`,
    ],
    PT_NO_CREDIT: ['مفيش حصص فاضلة في الباقة دي.', 'No sessions left in this package.'],
    PT_PACKAGE_EXPIRED: ['باقة الـPT انتهت صلاحيتها.', 'The PT package has expired.'],
    SESSION_CONFLICT: [
      'الميعاد ده اتحجز أو بيتصادم مع حصة تانية — اختار ميعاد تاني.',
      'That time was just taken or clashes with another session — pick another time.',
    ],
    OUTSIDE_AVAILABILITY: [
      'الميعاد ده بره مواعيد المدرب المتاحة — اختار من المواعيد المعروضة.',
      "That time is outside the coach's availability — pick one of the shown times.",
    ],
    TRAINER_FULL: ['المدرب مكتمل العدد ومش بيقبل عملاء جداد دلوقتي.', 'The coach is fully booked and not accepting new clients.'],
    TRAINER_NOT_ACCEPTING: ['المدرب مش بيقبل عملاء جداد دلوقتي.', 'The coach is not accepting new clients right now.'],
    ALREADY_BOOKED: ['إنت حاجز الكلاس ده أصلًا.', 'You already have a booking for this class.'],
    CLASS_ALREADY_STARTED: ['الكلاس ده بدأ خلاص ومش هينفع تحجزه.', 'This class has already started.'],
    REFUND_EXCEEDS_PAYMENT: [
      'مبلغ الاسترجاع أكبر من اللي فاضل من الدفعة.',
      'The refund is more than what is left of this payment.',
    ],
    VALIDATION_ERROR: ['فيه بيانات ناقصة أو مش صح — راجع الخانات وحاول تاني.', 'Some details are missing or invalid — check the fields and retry.'],
    DAY_ALREADY_CLOSED: ['اليوم ده اتقفل قبل كده ومش هيتقفل تاني.', 'This day was already closed and cannot be closed again.'],
    EMAIL_TAKEN: ['الإيميل ده مسجل لعضو موجود — دوّر عليه وجدّد له بدل إنشاء حساب جديد.', 'This email belongs to an existing member — search and renew them instead of creating a new account.'],
    MEMBER_SUSPENDED: [`${who}حساب العضو موقوف — الدخول مرفوض لحد إعادة التفعيل من صفحة الأعضاء.`, `${who}the member account is suspended — entry is refused until reactivated from Members.`],
    UNAUTHENTICATED: ['الجلسة انتهت — سجّل دخول تاني.', 'Your session ended — sign in again.'],
  };
  if (map[code]) return txt(locale, map[code][0], map[code][1]);
  // لو الباك لسه بيرجع كود عام بس رسالة مميزة، نميّز السبب من نص الرسالة
  // بدل ما نعرض رسالة عامة (خصوصًا في رفض مسح الحضور).
  if (err instanceof Error && err.message) {
    const m = err.message.toLowerCase();
    const byMessage: [RegExp, string][] = [
      [/already (checked in|inside)|still inside/, 'ALREADY_CHECKED_IN'],
      [/suspended/, 'MEMBER_SUSPENDED'],
      [/frozen/, 'MEMBERSHIP_FROZEN'],
      [/cancelled|canceled/, 'MEMBERSHIP_CANCELLED'],
      [/no (active )?membership|without a membership|membership not found/, 'NO_MEMBERSHIP'],
      [/membership (has )?expired|expired membership/, 'MEMBERSHIP_EXPIRED'],
      [/not (fully )?paid|pending payment|awaiting payment/, 'MEMBERSHIP_NOT_PAID'],
      [/invalid (qr|code|token)/, 'INVALID_QR_TOKEN'],
    ];
    for (const [pattern, key] of byMessage) {
      if (pattern.test(m)) return txt(locale, map[key][0], map[key][1]);
    }
  }
  if (err instanceof Error && /[؀-ۿ]/.test(err.message)) return err.message;
  if (locale === 'en' && err instanceof Error && err.message) return err.message;
  return txt(locale, 'حصلت مشكلة وما تمش الإجراء — حاول تاني.', 'Something went wrong and nothing was saved — try again.');
}

export function daysLeft(end: string | Date | null | undefined): number | null {
  if (!end) return null;
  const ms = new Date(end).getTime() - Date.now();
  if (Number.isNaN(ms)) return null;
  return Math.ceil(ms / 86_400_000);
}

export type MembershipState = 'none' | 'active' | 'expiring' | 'expired' | 'pending' | 'frozen' | 'cancelled';
export function membershipState(m: any): MembershipState {
  if (!m) return 'none';
  // الحالة الفعالة من الباك (التواريخ تكسب على ACTIVE/EXPIRED المخزنة)
  const status = m.effectiveStatus ?? m.status;
  if (status === 'PENDING_PAYMENT') return 'pending';
  if (status === 'CANCELLED') return 'cancelled';
  if (status === 'FROZEN') return 'frozen';
  const left = daysLeft(m.endDate);
  if (left !== null && left < 0) return 'expired';
  if (status === 'EXPIRED' && left === null) return 'expired';
  if (left !== null && left <= 7) return 'expiring';
  return 'active';
}

export function daysLeftText(locale: Locale, end: string | Date | null | undefined): string {
  const left = daysLeft(end);
  if (left === null) return '—';
  if (left < 0) return txt(locale, `منتهية من ${Math.abs(left)} يوم`, `expired ${Math.abs(left)}d ago`);
  if (left === 0) return txt(locale, 'بتخلص النهارده', 'ends today');
  if (left === 1) return txt(locale, 'فاضل يوم واحد', '1 day left');
  return txt(locale, `فاضل ${left} يوم`, `${left} days left`);
}

// حدود اليوم بتوقيت القاهرة (مش توقيت جهاز الأدمن) لاستعلامات "النهارده".
export function cairoDayRange(offsetDays = 0): { date: string; fromIso: string; toIso: string } {
  const now = new Date(Date.now() + offsetDays * 86_400_000);
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(now);
  // فرق القاهرة عن UTC في اليوم ده (بيتغير مع التوقيت الصيفي)
  const asUtc = new Date(`${date}T12:00:00Z`);
  const cairoNoon = new Date(asUtc.toLocaleString('en-US', { timeZone: 'Africa/Cairo' }));
  const offsetMs = cairoNoon.getTime() - asUtc.getTime();
  const from = new Date(new Date(`${date}T00:00:00Z`).getTime() - offsetMs);
  const to = new Date(from.getTime() + 86_400_000 - 1000);
  return { date, fromIso: from.toISOString(), toIso: to.toISOString() };
}

// جلب كل صفحات قائمة (حد أقصى 10 صفحات × 100) مع علامة لو لسه فيه أكتر.
export async function apiListAll(path: string): Promise<{ rows: any[]; total: number; truncated: boolean }> {
  const sep = path.includes('?') ? '&' : '?';
  const rows: any[] = [];
  let total = 0;
  for (let page = 1; page <= 10; page += 1) {
    const res = await api<any>(`${path}${sep}page=${page}&pageSize=100`);
    const batch: any[] = Array.isArray(res.data) ? res.data : [];
    rows.push(...batch);
    total = typeof res.total === 'number' ? res.total : rows.length;
    if (rows.length >= total || batch.length === 0) break;
  }
  return { rows, total, truncated: rows.length < total };
}

export function isTodayCairo(value: string | Date | null | undefined): boolean {
  if (!value) return false;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return false;
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' });
  return fmt.format(d) === fmt.format(new Date());
}

// قائمة إجراءات مدمجة (⋯) بدل أزرار كتير في كل صف.
export type MenuAction = { label: string; onClick: () => void; danger?: boolean; disabled?: boolean };
export function ActionsMenu({ label, actions }: { label: string; actions: MenuAction[] }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, insetInlineEnd: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (!menuRef.current?.contains(e.target as Node) && !btnRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') setOpen(false); }
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        className="grid min-h-11 min-w-11 place-items-center rounded-lg border border-border hover:border-primary"
        onClick={() => {
          const r = btnRef.current?.getBoundingClientRect();
          if (r) {
            const rtl = document.documentElement.dir === 'rtl';
            setPos({
              top: Math.min(r.bottom + 4, window.innerHeight - actions.length * 44 - 16),
              insetInlineEnd: rtl ? r.left : window.innerWidth - r.right,
            });
          }
          setOpen((v) => !v);
        }}
      >
        <MoreHorizontal size={18} aria-hidden />
      </button>
      {open && (
        <div
          ref={menuRef}
          role="menu"
          className="fixed z-50 min-w-48 rounded-xl border border-border bg-surface p-1 shadow-xl"
          style={{ top: pos.top, insetInlineEnd: pos.insetInlineEnd }}
        >
          {actions.map((a) => (
            <button
              key={a.label}
              type="button"
              role="menuitem"
              disabled={a.disabled}
              className={cn(
                'flex min-h-11 w-full items-center rounded-lg px-3 text-start text-sm font-semibold hover:bg-background disabled:opacity-50',
                a.danger && 'text-danger-text',
              )}
              onClick={() => { setOpen(false); a.onClick(); }}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

export type AvailabilityWindow = { weekday: number; startTime: string; endTime: string };
// ترتيب العرض: السبت..الجمعة (أسبوع الجيم)، والجمعة آخر يوم وساعاتها مختلفة.
const DAY_ORDER = [6, 0, 1, 2, 3, 4, 5];

export function AvailabilityEditor({
  windows,
  onChange,
}: {
  windows: AvailabilityWindow[];
  onChange: (windows: AvailabilityWindow[]) => void;
}) {
  const { locale } = useLocale();
  const x = useTxt();
  const days = locale === 'ar' ? WEEKDAYS_AR : WEEKDAYS_EN;

  function dayWindows(weekday: number) {
    return windows.filter((w) => w.weekday === weekday);
  }
  function setDay(weekday: number, next: AvailabilityWindow[]) {
    onChange([...windows.filter((w) => w.weekday !== weekday), ...next]);
  }
  function applyToAllDays(weekday: number) {
    const template = dayWindows(weekday);
    if (template.length === 0) return;
    onChange(
      DAY_ORDER.flatMap((d) => template.map((w) => ({ ...w, weekday: d }))),
    );
  }

  return (
    <div className="grid gap-2">
      <p className="text-sm text-muted">
        {x(
          'فعّل اليوم وحط مواعيده. «طبّق على كل الأيام» بينسخ مواعيد اليوم ده للأسبوع كله، وبعدها عدّل أي يوم لوحده (الجمعة ساعاتها مختلفة).',
          'Turn a day on and set its hours. “Apply to all days” copies that day to the whole week; then tweak any day (Friday hours differ).',
        )}
      </p>
      {DAY_ORDER.map((weekday) => {
        const rows = dayWindows(weekday);
        const on = rows.length > 0;
        const isFriday = weekday === 5;
        const fridayOutside = isFriday && rows.some((w) => w.startTime < '14:00' || w.endTime > '22:00');
        return (
          <div
            key={weekday}
            className={cn(
              'rounded-xl border p-3',
              isFriday ? 'border-warning/60 bg-warning/5' : 'border-border',
              !on && 'opacity-70',
            )}
          >
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex min-h-11 cursor-pointer items-center gap-2 font-bold">
                <input
                  type="checkbox"
                  checked={on}
                  className="h-5 w-5 accent-[var(--primary)]"
                  onChange={(e) =>
                    setDay(weekday, e.target.checked
                      ? [{ weekday, startTime: isFriday ? '14:00' : '10:00', endTime: '22:00' }]
                      : [])
                  }
                />
                {days[weekday]}
              </label>
              {isFriday && (
                <span className="rounded-full bg-warning/20 px-2.5 py-1 text-xs font-bold text-warning-text">
                  {x('الجمعة: الجيم ٢ الضهر – ١٠ بالليل', 'Friday: gym 14:00 – 22:00')}
                </span>
              )}
              {!on && <span className="text-sm text-muted">{x('إجازة — مفيش حجوزات', 'Off — no bookings')}</span>}
              {on && (
                <button
                  type="button"
                  className="ms-auto min-h-11 rounded-lg px-2 text-sm font-semibold text-primary-text hover:bg-background"
                  onClick={() => applyToAllDays(weekday)}
                >
                  {x('طبّق على كل الأيام', 'Apply to all days')}
                </button>
              )}
            </div>
            {rows.map((w, i) => (
              <div key={i} className="mt-2 flex flex-wrap items-center gap-2">
                <Input
                  type="time"
                  className="w-36"
                  aria-label={x(`بداية ${days[weekday]}`, `${days[weekday]} start`)}
                  value={w.startTime}
                  onChange={(e) => setDay(weekday, rows.map((r, j) => (j === i ? { ...r, startTime: e.target.value } : r)))}
                />
                <span aria-hidden>–</span>
                <Input
                  type="time"
                  className="w-36"
                  aria-label={x(`نهاية ${days[weekday]}`, `${days[weekday]} end`)}
                  value={w.endTime}
                  onChange={(e) => setDay(weekday, rows.map((r, j) => (j === i ? { ...r, endTime: e.target.value } : r)))}
                />
                {rows.length > 1 && (
                  <button
                    type="button"
                    className="min-h-11 rounded-lg px-2 text-sm font-semibold text-danger-text hover:bg-background"
                    onClick={() => setDay(weekday, rows.filter((_, j) => j !== i))}
                  >
                    {x('شيل الفترة دي', 'Remove period')}
                  </button>
                )}
              </div>
            ))}
            {on && (
              <button
                type="button"
                className="mt-1 min-h-11 rounded-lg px-2 text-sm font-semibold text-primary-text hover:bg-background"
                onClick={() => setDay(weekday, [...rows, { weekday, startTime: '18:00', endTime: '22:00' }])}
              >
                {x('+ فترة تانية في نفس اليوم', '+ Another period same day')}
              </button>
            )}
            {fridayOutside && (
              <p role="alert" className="mt-1 text-sm font-semibold text-warning-text">
                {x(
                  'تنبيه: مواعيد الجمعة دي بره ساعات الجيم يوم الجمعة (٢ الضهر – ١٠ بالليل).',
                  'Heads up: these Friday hours are outside Friday gym hours (14:00 – 22:00).',
                )}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function validateWindows(windows: AvailabilityWindow[], locale: Locale): string | null {
  const days = locale === 'ar' ? WEEKDAYS_AR : WEEKDAYS_EN;
  for (const w of windows) {
    if (!w.startTime || !w.endTime) {
      return txt(locale, `حط بداية ونهاية ليوم ${days[w.weekday]} أو اقفله.`, `Set both start and end for ${days[w.weekday]}, or turn it off.`);
    }
    if (w.endTime <= w.startTime) {
      return txt(locale, `يوم ${days[w.weekday]}: وقت النهاية لازم يكون بعد البداية.`, `${days[w.weekday]}: end time must be after start time.`);
    }
  }
  return null;
}

export function Banner({ tone, children }: { tone: 'success' | 'danger' | 'warning' | 'info'; children: ReactNode }) {
  const tones = {
    success: 'bg-success/10 text-success-text border-success/40',
    danger: 'bg-danger/10 text-danger-text border-danger/40',
    warning: 'bg-warning/10 text-warning-text border-warning/50',
    info: 'bg-primary/10 text-primary-text border-primary/40',
  } as const;
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cn('mb-4 rounded-xl border px-4 py-3 font-semibold', tones[tone])}>
      {children}
    </div>
  );
}

export { Button };
