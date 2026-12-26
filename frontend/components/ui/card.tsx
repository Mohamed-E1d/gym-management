import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('dash-card rounded-2xl border border-border bg-surface p-6 shadow-sm', className)}
      {...props}
    />
  );
}
