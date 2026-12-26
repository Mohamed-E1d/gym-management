import { Prisma } from '@prisma/client';
import { cairoToday } from './dates';

// قواعد بيزنس نقية (pure functions) — سهلة التيست من غير داتابيز.

// سعر باقة الـPT = سعر حصة المدرب × عدد الحصص × (1 − خصم الباقة)
export function ptPackagePrice(
  sessionPrice: Prisma.Decimal,
  sessionCount: number,
  discountPercent: Prisma.Decimal,
): Prisma.Decimal {
  return sessionPrice
    .mul(sessionCount)
    .mul(new Prisma.Decimal(100).minus(discountPercent).div(100))
    .toDecimalPlaces(2);
}

// عمولة المدرب بتتحسب عند إكمال الحصة بس، من السعر والريت الـsnapshot
export function commissionAmount(
  sessionPriceSnapshot: Prisma.Decimal,
  rateSnapshot: Prisma.Decimal,
): Prisma.Decimal {
  return sessionPriceSnapshot.mul(rateSnapshot).div(100).toDecimalPlaces(2);
}

export type CancelOutcome = 'REFUNDED' | 'DEDUCTED';

// سياسة الإلغاء: قبل أكتر من 12 ساعة الحصة ترجع، بعد كده تتخصم
export function memberCancelOutcome(
  sessionStart: Date,
  now: Date,
  windowHours = 12,
): CancelOutcome {
  const hoursBefore = (sessionStart.getTime() - now.getTime()) / 3_600_000;
  return hoursBefore > windowHours ? 'REFUNDED' : 'DEDUCTED';
}

// التجديد بيبدأ بعد نهاية العضوية الحالية — مفيش أيام تضيع ولا تتداخل
export function renewalWindow(currentEnd: Date, durationDays: number) {
  const startDate = new Date(currentEnd);
  startDate.setUTCDate(startDate.getUTCDate() + 1);
  const endDate = new Date(startDate);
  endDate.setUTCDate(endDate.getUTCDate() + durationDays - 1);
  return { startDate, endDate };
}

export function membershipWindow(from: Date, durationDays: number) {
  const startDate = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  const endDate = new Date(startDate);
  endDate.setUTCDate(endDate.getUTCDate() + durationDays - 1);
  return { startDate, endDate };
}

// الحالة الفعالة للعضوية: التواريخ تكسب الحالة المخزنة في حالتي
// ACTIVE/EXPIRED بس (دي حالات زمنية)، عشان صف مخزن EXPIRED ولسه
// تاريخ انتهائه في المستقبل ما يظهرش «منتهي» وهو ساري فعليًا، والعكس:
// ACTIVE عدّى تاريخ انتهائه يبقى EXPIRED حتى لو محدش حدّث الصف.
// الحالات الصريحة (PENDING_PAYMENT/FROZEN/SUSPENDED/CANCELLED) قرارات
// إدارية/مالية، التواريخ ما تلغيهاش.
export type EffectiveMembershipStatus =
  | 'PENDING_PAYMENT'
  | 'ACTIVE'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'SUSPENDED'
  | 'FROZEN'
  | 'NOT_STARTED';

export function effectiveMembershipStatus(
  m: { status: string; startDate: Date; endDate: Date },
  now = new Date(),
): EffectiveMembershipStatus {
  if (m.status !== 'ACTIVE' && m.status !== 'EXPIRED') {
    return m.status as EffectiveMembershipStatus;
  }
  // حدود العضوية أيام عمل بتوقيت القاهرة، مش UTC — عند منتصف ليل
  // القاهرة العضوية اللي بدأت النهارده لازم تبقى سارية فورًا.
  const today = cairoToday(now).getTime();
  if (today > m.endDate.getTime() + 86_399_999) return 'EXPIRED';
  if (m.startDate.getTime() > today) return 'NOT_STARTED';
  return 'ACTIVE';
}

// العضوية سارية دلوقتي = حالتها الفعالة ACTIVE (تواريخ + حالة مع بعض)
export function isMembershipActive(
  m: { status: string; startDate: Date; endDate: Date },
  now = new Date(),
): boolean {
  return effectiveMembershipStatus(m, now) === 'ACTIVE';
}

// يوم وساعة بتوقيت القاهرة — مواعيد المدربين محلية مش UTC
export function cairoWeekdayAndTime(date: Date): { weekday: number; time: string } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Cairo',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  const hour = get('hour') === '24' ? '00' : get('hour');
  return { weekday, time: `${hour}:${get('minute')}` };
}

export function isWithinAvailability(
  windows: { weekday: number; startTime: string; endTime: string }[],
  start: Date,
  end: Date,
): boolean {
  const s = cairoWeekdayAndTime(start);
  const e = cairoWeekdayAndTime(end);
  if (s.weekday !== e.weekday) return false;
  return windows.some(
    (w) => w.weekday === s.weekday && w.startTime <= s.time && e.time <= w.endTime,
  );
}
