// تنسيق موحد: تاريخ DD/MM/YYYY وفلوس EGP بـIntl (docs/DESIGN-SYSTEM.md §3)
export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo' }).format(new Date(value));
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

export function formatMoney(value: string | number | null | undefined): string {
  const amount = Number(value ?? 0);
  return `${new Intl.NumberFormat('en-EG', { maximumFractionDigits: 2 }).format(amount)} EGP`;
}
