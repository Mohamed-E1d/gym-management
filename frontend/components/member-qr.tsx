'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { RefreshCw } from 'lucide-react';
import { useApi } from '@/lib/use-api';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { EmptyState, ErrorState, LoadingState } from './states';

// كود الدخول: العضو يوريه للاستقبال وهم يعملوا scan
export function MemberQrCard() {
  const { data, error, loading, reload } = useApi<any>('/api/v1/member/qr');
  const [refreshing, setRefreshing] = useState(false);
  const token = data?.qrToken ?? data?.data?.qrToken ?? data?.data?.token ?? data?.token;
  return (
    <Card className="mt-6">
      <h2 className="font-bold">Your entry code</h2>
      <p className="mt-1 text-sm text-muted">Show this at the front desk when you arrive and we will scan you in.</p>
      <div className="mt-4">
        {loading ? <LoadingState />
          : error ? <ErrorState message={error} onRetry={reload} />
          : !token ? <EmptyState text="No entry code yet. Ask the front desk if this keeps happening." />
          : (
            <div className="flex flex-wrap items-center gap-5">
              <div className="rounded-2xl bg-white p-3" role="img" aria-label="Your gym entry QR code">
                <QRCodeSVG value={String(token)} size={168} />
              </div>
              <div>
                <p className="max-w-56 break-all text-xs text-muted" dir="ltr">{String(token)}</p>
                <Button variant="outline" className="mt-3" disabled={refreshing}
                  onClick={async () => { setRefreshing(true); await reload(); setRefreshing(false); }}>
                  <RefreshCw size={16} aria-hidden /> {refreshing ? 'Refreshing…' : 'Refresh code'}
                </Button>
              </div>
            </div>
          )}
      </div>
    </Card>
  );
}
