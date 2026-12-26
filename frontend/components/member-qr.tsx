'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import Link from 'next/link';
import { QRCodeSVG } from 'qrcode.react';
import { Check, Copy, Maximize2, Minimize2, QrCode, RefreshCw, TriangleAlert } from 'lucide-react';
import { useApi } from '@/lib/use-api';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { ErrorState, LoadingState } from './states';
import { useLocale } from '@/lib/i18n';
import { formatDate } from '@/lib/format';
import { daysLeftText, membershipState, useTxt } from './dashboard-shared';

// كود الدخول: العضو يوريه للاستقبال وهم يعملوا scan.
// لو مفيش عضوية شغالة الكود بيختفي خالص (مش هيتقبل عند الباب أصلًا)
// وبيظهر تحذير + زر تجديد/دفع واضح كفعل أساسي.
export function MemberQrCard() {
  const { locale, t } = useLocale();
  const x = useTxt();
  const qr = useApi<any>('/api/v1/member/qr');
  const memberships = useApi<{ data: any[] }>('/api/v1/member/membership');
  const [refreshing, setRefreshing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  const token = qr.data?.qrToken ?? qr.data?.data?.qrToken ?? qr.data?.data?.token ?? qr.data?.token;
  const rows = memberships.data?.data ?? [];
  // أحدث عضوية ذات معنى: شغالة/مجمدة/مستنية دفع الأول، وبعدين أحدث منتهية
  const current =
    rows.find((r) => ['active', 'expiring', 'frozen'].includes(membershipState(r)))
    ?? rows.find((r) => membershipState(r) === 'pending')
    ?? rows.find((r) => membershipState(r) === 'expired')
    ?? null;
  const state = membershipState(current);
  const canEnter = state === 'active' || state === 'expiring';

  return (
    <Card className="mt-6 p-4 sm:p-5">
      <div className="flex flex-wrap items-start gap-3">
        <div>
          <h2 className="font-bold">{t('app.your_entry_code_a12334')}</h2>
          <p className="mt-1 text-sm text-muted">
            {canEnter
              ? t('app.show_this_at_the_front_7b4a55')
              : x('الكود مش هيتقبل عند الباب من غير عضوية شغالة ومدفوعة.', 'The code will not be accepted at the door without an active paid membership.')}
          </p>
        </div>
        {canEnter && current && (
          <span className="ms-auto rounded-full bg-success/15 px-3 py-1 text-xs font-bold text-success-text">
            {x('عضوية شغالة', 'Membership active')} · {daysLeftText(locale, current.endDate)}
          </span>
        )}
      </div>

      <div className="mt-4">
        {qr.loading || memberships.loading ? <LoadingState />
          : qr.error ? <ErrorState message={qr.error} onRetry={qr.reload} />
          : memberships.error ? <ErrorState message={memberships.error} onRetry={memberships.reload} />
          : !canEnter ? (
            <div role="alert" className="rounded-xl border border-danger/40 bg-danger/10 p-4">
              <p className="flex items-center gap-2 font-extrabold text-danger-text">
                <TriangleAlert size={20} aria-hidden />
                {state === 'none' || state === 'cancelled'
                  ? x('مفيش عضوية — الكود مخفي', 'No membership — code hidden')
                  : state === 'pending'
                    ? x('العضوية مستنية الدفع — الكود مخفي لحد ما تتدفع', 'Membership awaiting payment — code hidden until paid')
                    : state === 'frozen'
                      ? x('العضوية متجمدة — الكود مخفي لحد فك التجميد', 'Membership frozen — code hidden until unfrozen')
                      : x('العضوية منتهية — الكود مخفي', 'Membership expired — code hidden')}
              </p>
              <p className="mt-1 text-sm text-muted">
                {current?.endDate && state === 'expired'
                  ? `${x('انتهت', 'Ended')} ${formatDate(current.endDate)} (${daysLeftText(locale, current.endDate)}). `
                  : ''}
                {x('جدّد وادفع وهيظهر الكود على طول وتقدر تدخل.', 'Renew and pay and the code appears right away so you can enter.')}
              </p>
              <Link
                href="/member/membership"
                className="mt-3 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-bold text-primary-foreground hover:opacity-90"
              >
                <QrCode size={16} aria-hidden />
                {state === 'pending'
                  ? x('ادفع العضوية دلوقتي', 'Pay for the membership now')
                  : x('جدّد عضويتك دلوقتي', 'Renew your membership now')}
              </Link>
            </div>
          ) : !token ? (
            <p className="text-sm font-semibold text-warning-text">
              {x('لسه مفيش كود دخول — اطلبه من الاستقبال.', 'No entry code yet — ask the front desk.')}
            </p>
          ) : (
            <div className="flex flex-wrap items-start gap-4">
              <div className="grid max-w-full gap-2">
                <div className="justify-self-start rounded-xl bg-white p-2" role="img" aria-label={t('app.your_gym_entry_qr_code_32ea2e')}>
                  <QRCodeSVG value={String(token)} size={expanded ? 280 : 116} />
                </div>
                {/* الكود النصي تحت الـQR: لو المسح ما نفعش، الاستقبال يدخّله يدويًا
                    من خانة «كود العضو» في صفحة الحضور. dir=ltr + select-all للنسخ. */}
                <div className="grid gap-1">
                  <p className="text-xs font-semibold text-muted">
                    {x('أو ادّي الكود ده للاستقبال يدخّلوه يدويًا:', 'Or give this code to the front desk to type in manually:')}
                  </p>
                  <div className="flex max-w-full flex-wrap items-center gap-2">
                    <code
                      dir="ltr"
                      className={`max-w-full select-all break-all rounded-lg border border-border bg-background px-3 py-2 text-start font-mono font-bold tracking-wider ${
                        expanded ? 'text-2xl leading-snug' : 'text-base'
                      }`}
                    >
                      {String(token)}
                    </code>
                    <Button
                      variant="outline"
                      aria-label={x('انسخ الكود النصي', 'Copy the text code')}
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(String(token));
                          setCopied(true);
                          setTimeout(() => setCopied(false), 2000);
                        } catch { /* النسخ مش متاح — الكود نفسه قابل للتحديد يدويًا */ }
                      }}
                    >
                      {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
                      {copied ? x('اتنسخ ✓', 'Copied ✓') : x('انسخ الكود', 'Copy code')}
                    </Button>
                  </div>
                </div>
              </div>
              <div className="grid gap-2">
                <Button onClick={() => setExpanded((v) => !v)}>
                  {expanded ? <Minimize2 size={16} aria-hidden /> : <Maximize2 size={16} aria-hidden />}
                  {expanded ? x('صغّر الكود', 'Shrink code') : x('كبّر الكود للمسح', 'Enlarge code for scanning')}
                </Button>
                <Button
                  variant="outline"
                  disabled={refreshing}
                  onClick={async () => { setRefreshing(true); await qr.reload(); setRefreshing(false); }}
                >
                  <RefreshCw size={16} aria-hidden />
                  {refreshing ? t('app.refreshing_5c123d') : t('app.refresh_code_0b4539')}
                </Button>
                {state === 'expiring' && (
                  <Link href="/member/membership" className="inline-flex min-h-11 items-center justify-center rounded-lg px-3 text-sm font-bold text-warning-text underline">
                    {x('عضويتك قربت تخلص — جدّد بدري', 'Membership ending soon — renew early')}
                  </Link>
                )}
              </div>
            </div>
          )}
      </div>
    </Card>
  );
}
