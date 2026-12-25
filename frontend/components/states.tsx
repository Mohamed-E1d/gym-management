import { Button } from './ui/button';
import messages from '@/messages/en.json';

export function LoadingState() {
  return (
    <div className="grid gap-3" aria-busy="true" aria-label={messages.common.loading}>
      {[1, 2, 3].map((i) => (
        <div key={i} className="h-16 animate-pulse rounded-2xl bg-surface" />
      ))}
    </div>
  );
}

export function EmptyState({ text = messages.common.empty }: { text?: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-border p-10 text-center text-muted">
      {text}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="rounded-2xl border border-danger/40 bg-danger/10 p-6 text-center">
      <p className="mb-3 font-semibold">{message}</p>
      <Button variant="outline" onClick={onRetry}>
        {messages.common.retry}
      </Button>
    </div>
  );
}
