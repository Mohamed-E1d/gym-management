import { cn } from '@/lib/utils';

// ألوان الحالات ثابتة في كل النظام: نشط/مدفوع أخضر،
// قيد الانتظار/قرب ينتهي أصفر، منتهي/ملغي أحمر
const tones: Record<string, string> = {
  ACTIVE: 'bg-success/15 text-success',
  COMPLETED: 'bg-success/15 text-success',
  PAID: 'bg-success/15 text-success',
  BOOKED: 'bg-primary/15 text-primary',
  PENDING: 'bg-warning/20 text-warning',
  PENDING_PAYMENT: 'bg-warning/20 text-warning',
  EXPIRED: 'bg-danger/15 text-danger',
  CANCELLED: 'bg-danger/15 text-danger',
  LATE_CANCELLED: 'bg-danger/15 text-danger',
  NO_SHOW: 'bg-danger/15 text-danger',
  SUSPENDED: 'bg-danger/15 text-danger',
  REFUNDED: 'bg-danger/15 text-danger',
  PARTIALLY_REFUNDED: 'bg-warning/20 text-warning',
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={cn(
        'inline-flex rounded-full px-2.5 py-1 text-xs font-semibold',
        tones[status] || 'bg-muted/15 text-muted',
      )}
    >
      {status.replaceAll('_', ' ')}
    </span>
  );
}
