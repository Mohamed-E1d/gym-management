// تنسيق موحد: تاريخ DD/MM/YYYY وفلوس EGP بـIntl (docs/DESIGN-SYSTEM.md §3)
function valid(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}
export function formatDate(value: string | Date | null | undefined): string {
  const d = valid(value);
  if (!d) return '—';
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
}
export function formatDateTime(value: string | Date | null | undefined): string {
  const d = valid(value);
  if (!d) return '—';
  const date = formatDate(d);
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  return `${date} ${time}`;
}
export function formatTime(value: string | Date | null | undefined): string {
  const d = valid(value);
  if (!d) return typeof value === 'string' && value ? value.slice(0, 5) : '—';
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
}
export function formatMoney(value: string | number | null | undefined): string {
  const amount = Number(value ?? 0);
  return `${new Intl.NumberFormat('en-EG', { maximumFractionDigits: 2 }).format(amount)} EGP`;
}
export const WEEKDAYS_EN = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
export const WEEKDAYS_AR = ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
