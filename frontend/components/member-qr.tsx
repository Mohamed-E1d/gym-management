'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { RefreshCw } from 'lucide-react';
import { useApi } from '@/lib/use-api';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { EmptyState, ErrorState, LoadingState } from './states';
import { useLocale } from '@/lib/i18n';

// كود الدخول: العضو يوريه للاستقبال وهم يعملوا scan
export function MemberQrCard() {
  const { t } = useLocale();
  const { data, error, loading, reload } = useApi<any>('/api/v1/member/qr');
  const [refreshing, setRefreshing] = useState(false);
  const token = data?.qrToken ?? data?.data?.qrToken ?? data?.data?.token ?? data?.token;
  return (
    <Card className="mt-6">
      <h2 className="font-bold">{t('app.your_entry_code_a12334')}</h2>
      <p className="mt-1 text-sm text-muted">{t('app.show_this_at_the_front_7b4a55')}</p>
      <div className="mt-4">
        {loading ? <LoadingState />
          : error ? <ErrorState message={error} onRetry={reload} />
          : !token ? <EmptyState text={t('app.no_entry_code_yet_ask_274bc9')} />
          : (
            <div className="flex flex-wrap items-center gap-5">
              <div className="rounded-2xl bg-white p-3" role="img" aria-label={t('app.your_gym_entry_qr_code_32ea2e')}>
                <QRCodeSVG value={String(token)} size={168} />
              </div>
              <div>
                <p className="max-w-56 break-all text-xs text-muted" dir="ltr">{String(token)}</p>
                <Button variant="outline" className="mt-3" disabled={refreshing}
                  onClick={async () => { setRefreshing(true); await reload(); setRefreshing(false); }}>
                  <RefreshCw size={16} aria-hidden /> {refreshing ? t('app.refreshing_5c123d') : t('app.refresh_code_0b4539')}
                </Button>
              </div>
            </div>
          )}
      </div>
    </Card>
  );
}
