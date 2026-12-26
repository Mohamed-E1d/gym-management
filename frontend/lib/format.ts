// تنسيق موحد: تاريخ DD/MM/YYYY وفلوس EGP بـIntl (docs/DESIGN-SYSTEM.md §3)
//
// Bidi: القيم اللاتينية (EGP والأرقام والنقط والشرطات في التواريخ والمواعيد)
// بتتغلّف بعازل اتجاه LTR ‏(U+2066 … U+2069) عشان تفضل وحدة واحدة بترتيبها
// الصحيح لما تتحط جوه جملة عربي RTL، بدل ما النقطة أو EGP يقفزوا لطرف تاني.
export function isolateLtr(value: string): string {
  return `\u2066${value}\u2069`;
}

function valid(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}
function rawDate(value: string | Date | null | undefined): string {
  // تاريخ يوم بس (YYYY-MM-DD) يتعرض زي ما هو DD/MM/YYYY من غير تحويل توقيت
  // يزحزحه يوم لورا/قدام حسب توقيت الجهاز.
  if (typeof value === 'string') {
    const m = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  }
  const d = valid(value);
  if (!d) return '—';
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
}
function rawTime(value: string | Date | null | undefined): string {
  const d = valid(value);
  if (!d) return typeof value === 'string' && value ? value.slice(0, 5) : '—';
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
}
export function formatDate(value: string | Date | null | undefined): string {
  const date = rawDate(value);
  return date === '—' ? date : isolateLtr(date);
}
export function formatDateTime(value: string | Date | null | undefined): string {
  // يوم بس من غير وقت: تاريخ بس، مش وقت وهمي من تحويل التوقيت
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return formatDate(value);
  const d = valid(value);
  if (!d) return '—';
  return isolateLtr(`${rawDate(d)} ${rawTime(d)}`);
}
export function formatTime(value: string | Date | null | undefined): string {
  const time = rawTime(value);
  return time === '—' ? time : isolateLtr(time);
}
/** مدى مواعيد كوحدة LTR واحدة: 18:00 – 19:00 ما تتقلبش جوه العربي. */
export function formatTimeRange(
  start: string | Date | null | undefined,
  end: string | Date | null | undefined,
): string {
  const from = rawTime(start);
  const to = rawTime(end);
  if (from === '—') return to === '—' ? '—' : isolateLtr(to);
  return isolateLtr(to === '—' ? from : `${from} – ${to}`);
}
export function formatNumber(value: string | number | null | undefined): string {
  const amount = Number(value);
  if (value === null || value === undefined || value === '' || !Number.isFinite(amount)) return '—';
  return isolateLtr(new Intl.NumberFormat('en-EG', { maximumFractionDigits: 2 }).format(amount));
}
export function formatMoney(value: string | number | null | undefined): string {
  const amount = Number(value ?? 0);
  if (!Number.isFinite(amount)) return '—';
  return isolateLtr(`${new Intl.NumberFormat('en-EG', { maximumFractionDigits: 2 }).format(amount)} EGP`);
}
export const WEEKDAYS_EN = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
export const WEEKDAYS_AR = ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
