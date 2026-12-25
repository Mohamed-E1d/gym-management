'use client';

import { cn } from '@/lib/utils';
import { useLocale } from '@/lib/i18n';
import { enumText } from '@/components/display';

// ألوان الحالات ثابتة في كل النظام: نشط/مدفوع أخضر،
// قيد الانتظار/قرب ينتهي أصفر، منتهي/ملغي أحمر
const tones: Record<string, string> = {
  ACTIVE: 'bg-success/15 text-success-text',
  COMPLETED: 'bg-success/15 text-success-text',
  PAID: 'bg-success/15 text-success-text',
  BOOKED: 'bg-primary/15 text-primary-text',
  FROZEN: 'bg-sky-500/15 text-sky-800 dark:text-sky-300',
  WAITLISTED: 'bg-warning/20 text-warning-text',
  CONFIRMED: 'bg-success/15 text-success-text',
  PENDING: 'bg-warning/20 text-warning-text',
  PENDING_PAYMENT: 'bg-warning/20 text-warning-text',
  EXPIRED: 'bg-danger/15 text-danger-text',
  CANCELLED: 'bg-danger/15 text-danger-text',
  LATE_CANCELLED: 'bg-danger/15 text-danger-text',
  NO_SHOW: 'bg-danger/15 text-danger-text',
  SUSPENDED: 'bg-danger/15 text-danger-text',
  REFUNDED: 'bg-danger/15 text-danger-text',
  PARTIALLY_REFUNDED: 'bg-warning/20 text-warning-text',
};

export function StatusBadge({ status }: { status: string }) {
  const { t } = useLocale();
  return (
    <span
      className={cn(
        'inline-flex rounded-full px-2.5 py-1 text-xs font-semibold',
        tones[status] || 'bg-muted/15 text-muted',
      )}
    >
      {enumText(t, status)}
    </span>
  );
}
