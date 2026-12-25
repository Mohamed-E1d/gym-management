'use client';

import { Button } from './ui/button';
import { useLocale } from '@/lib/i18n';
import { errorText } from './display';

export function LoadingState() {
  const { t } = useLocale();
  return (
    <div className="grid gap-3" aria-busy="true" aria-label={t('common.loading')}>
      {[1, 2, 3].map((i) => (<div key={i} className="h-16 animate-pulse rounded-2xl bg-surface" />))}
    </div>
  );
}
export function EmptyState({ text }: { text?: string }) {
  const { t } = useLocale();
  return <div className="rounded-2xl border border-dashed border-border p-10 text-center text-muted">{text ?? t('common.empty')}</div>;
}
export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { locale, t } = useLocale();
  return (
    <div className="rounded-2xl border border-danger/40 bg-danger/10 p-6 text-center" role="alert">
      <p className="mb-3 font-semibold">{errorText(t, locale, message)}</p>
      <Button variant="outline" onClick={onRetry}>{t('common.retry')}</Button>
    </div>
  );
}
