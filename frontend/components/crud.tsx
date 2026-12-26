'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { X } from 'lucide-react';
import { Button } from './ui/button';
import { Input, Label } from './ui/input';
import { cn } from '@/lib/utils';
import { useLocale } from '@/lib/i18n';
import { errorText } from './display';

// Shared create/edit dialog for dashboard screens. It keeps the same
// IRON HOUSE tokens as the rest of the dashboard, traps the interaction
// in a labelled modal, closes on Escape, and never reports success
// before the server has answered.
export function FormDialog({
  open,
  title,
  description,
  submitLabel,
  pendingLabel,
  destructive = false,
  onClose,
  onSubmit,
  children,
}: {
  open: boolean;
  title: string;
  description?: string;
  submitLabel: string;
  pendingLabel?: string;
  destructive?: boolean;
  onClose: () => void;
  onSubmit: () => Promise<void>;
  children: ReactNode;
}) {
  const { locale, t } = useLocale();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // onClose/pending بيتغيروا مع كل render (الأب بيبني onClose جديدة مع كل حرف
  // بيتكتب)، فلو دخلوا deps الـeffect هيشتغل مع كل ضغطة: الـcleanup يرجّع
  // الفوكس لبره وبعدين يركّز أول فيلد، فالكتابة تقفز للفيلد اللي فوق.
  // بنقراهم من refs والـeffect بيشتغل بس لما الديالوج يفتح/يقفل.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const pendingRef = useRef(pending);
  pendingRef.current = pending;

  useEffect(() => {
    if (!open) return;
    setError('');
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const first = panelRef.current?.querySelector<HTMLElement>(
      'input, select, textarea, button:not([data-close])',
    );
    first?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && !pendingRef.current) onCloseRef.current();
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      previouslyFocused?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      await onSubmit();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('app.something_went_wrong_try_again_31a5bc'));
    } finally {
      setPending(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-end bg-charcoal/60 p-0 sm:place-items-center sm:p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !pending) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl bg-surface p-5 shadow-xl sm:max-w-lg sm:rounded-2xl sm:p-6"
      >
        <div className="mb-4 flex items-start gap-3">
          <div>
            <h2 id={titleId} className="text-xl font-extrabold">
              {title}
            </h2>
            {description && <p className="mt-1 text-sm text-muted">{description}</p>}
          </div>
          <button
            type="button"
            data-close
            aria-label={t('app.close_d3d2e6')}
            onClick={onClose}
            disabled={pending}
            className="ms-auto grid min-h-11 min-w-11 place-items-center rounded-lg text-muted hover:bg-background hover:text-foreground"
          >
            <X size={20} aria-hidden />
          </button>
        </div>
        <form onSubmit={submit} className="grid gap-4">
          {children}
          {error && (
            <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm font-semibold text-danger-text">
              {errorText(t, locale, error)}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              {t('app.cancel_ea4788')}</Button>
            <Button type="submit" variant={destructive ? 'destructive' : 'primary'} disabled={pending}>
              {pending ? (pendingLabel ?? t('app.saving_eedf6b')) : submitLabel}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <Label>{label}</Label>
      {children}
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        'min-h-11 w-full rounded-lg border border-border bg-surface px-3 text-foreground',
        className,
      )}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        'min-h-24 w-full rounded-lg border border-border bg-surface px-3 py-2 text-foreground placeholder:text-muted',
        className,
      )}
      {...props}
    />
  );
}

export function Checkbox({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-5 w-5 accent-[var(--primary)]"
      />
      {label}
    </label>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  const { locale, t } = useLocale();
  if (!children) return null;
  return (
    <p role="status" className="mb-4 rounded-lg bg-success/10 px-3 py-2 text-sm font-semibold text-success-text">
      {typeof children === 'string' ? errorText(t, locale, children) : children}
    </p>
  );
}

export function RowActions({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export function SmallButton({
  children,
  onClick,
  variant = 'outline',
  disabled,
}: {
  children: ReactNode;
  onClick: () => void;
  variant?: 'primary' | 'outline' | 'ghost' | 'destructive';
  disabled?: boolean;
}) {
  return (
    <Button
      type="button"
      variant={variant}
      disabled={disabled}
      onClick={onClick}
      className="min-h-11 px-4 text-sm"
    >
      {children}
    </Button>
  );
}

export { Input };
