'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Input } from '@/components/ui/input';
import { ListPage } from '@/components/list-page';
import { Notice, RowActions, Select, SmallButton } from '@/components/crud';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/input';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { formatDateTime } from '@/lib/format';
import { useLocale } from '@/lib/i18n';
import { errorText, isolate } from '@/components/display';

export default function AttendancePage() {
  const { locale, t } = useLocale();
  const members = useApi<{ data: any[] }>('/api/v1/admin/members?pageSize=100');
  const [memberId, setMemberId] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkingOutId, setCheckingOutId] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);


  const [qrToken, setQrToken] = useState('');
  const [scanning, setScanning] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorSupported = typeof window !== 'undefined' && 'BarcodeDetector' in window;

  async function scanToken(token: string) {
    const clean = token.trim();
    if (!clean) return;
    setNotice(''); setError(''); setScanning(true);
    try {
      const res = await api<{ data: any }>('/api/v1/admin/attendance/scan', {
        method: 'POST', body: JSON.stringify({ qrToken: clean }),
      });
      const name = res.data?.member?.name ?? res.data?.name ?? t('app.member_858ba4');
      setNotice(t('app.checked_in_at_6e7f95', { v0: name, v1: formatDateTime(res.data?.checkInAt ?? new Date()) }));
      setQrToken('');
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('app.that_code_was_not_accepted_b2311a'));
    } finally { setScanning(false); }
  }

  function stopCamera() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOn(false);
  }
  useEffect(() => stopCamera, []);

  async function startCamera() {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setCameraOn(true);
      requestAnimationFrame(async () => {
        if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play().catch(() => undefined); }
        const Detector = (window as any).BarcodeDetector;
        const detector = new Detector({ formats: ['qr_code'] });
        const tick = async () => {
          if (!streamRef.current || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes.length > 0) { stopCamera(); await scanToken(codes[0].rawValue); return; }
          } catch { /* keep trying */ }
          requestAnimationFrame(() => void tick());
        };
        void tick();
      });
    } catch {
      setError(t('app.camera_is_not_available_here_1dde2c'));
    }
  }

  async function checkIn(event: FormEvent) {
    event.preventDefault();
    setNotice('');
    setError('');
    setCheckingIn(true);
    try {
      const res = await api<{ data: any }>('/api/v1/admin/attendance/check-in', {
        method: 'POST',
        body: JSON.stringify({ memberId }),
      });
      setNotice(t('app.checked_in_at_6e7f95', { v0: res.data.member?.name ?? t('app.member_858ba4'), v1: formatDateTime(res.data.checkInAt) }));
      setMemberId('');
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('app.check_in_failed_b65034'));
    } finally {
      setCheckingIn(false);
    }
  }

  async function checkOut(row: any) {
    setNotice('');
    setError('');
    setCheckingOutId(row.id);
    try {
      const res = await api<{ data: any }>(`/api/v1/admin/attendance/${row.id}/check-out`, {
        method: 'POST',
      });
      setNotice(t('app.checked_out_at_67d66e', { v0: row.member.name, v1: formatDateTime(res.data.checkOutAt) }));
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('app.check_out_failed_626765'));
    } finally {
      setCheckingOutId('');
    }
  }

  return (
    <div className="grid gap-6">
      <div>
        <Notice>{notice}</Notice>
        {error && (
          <p role="alert" className="mb-4 rounded-lg bg-danger/10 px-3 py-2 text-sm font-semibold text-danger-text">
            {errorText(t, locale, error)}
          </p>
        )}
        <Card className="mb-6">
          <h2 className="mb-1 font-bold">{t('app.scan_a_member_code_47947e')}</h2>
          <p className="mb-3 text-sm text-muted">{t('app.point_the_camera_at_the_7c9f5a')}</p>
          {cameraOn && <video ref={videoRef} className="mb-3 aspect-video w-full rounded-xl bg-charcoal object-cover" muted playsInline aria-label={t('app.camera_preview_for_qr_scanning_1b4611')} />}
          <form onSubmit={(e) => { e.preventDefault(); void scanToken(qrToken); }} className="flex flex-wrap items-end gap-3">
            <div className="min-w-64 flex-1">
              <Label htmlFor="qr-token">{t('app.member_code_eb6e9c')}</Label>
              <Input id="qr-token" dir="ltr" className="text-start" value={qrToken} onChange={(e) => setQrToken(e.target.value)} placeholder={t('app.paste_or_type_the_code_a5197f')} autoComplete="off" />
            </div>
            <Button type="submit" disabled={scanning || !qrToken.trim()}>{scanning ? t('app.checking_cbe701') : t('app.check_in_with_code_488930')}</Button>
            {detectorSupported && (
              <Button type="button" variant="outline" onClick={() => (cameraOn ? stopCamera() : void startCamera())}>
                {cameraOn ? t('app.stop_camera_135156') : t('app.use_camera_1750e1')}
              </Button>
            )}
          </form>
          {!detectorSupported && <p className="mt-2 text-sm text-muted">{t('app.this_browser_can_t_scan_51e04d')}</p>}
        </Card>
        <Card>
          <h2 className="mb-3 font-bold">{t('app.check_in_a_member_8a9747')}</h2>
          <form onSubmit={checkIn} className="flex flex-wrap items-end gap-3">
            <div className="min-w-64 flex-1">
              <Label htmlFor="member">{t('app.member_858ba4')}</Label>
              <Select
                id="member"
                required
                value={memberId}
                onChange={(e) => setMemberId(e.target.value)}
              >
                <option value="">{t('app.choose_a_member_de0666')}</option>
                {(members.data?.data ?? []).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} — {isolate(m.email)}
                  </option>
                ))}
              </Select>
            </div>
            <Button type="submit" disabled={checkingIn}>
              {checkingIn ? t('app.checking_in_f1184c') : t('app.check_in_275d15')}
            </Button>
          </form>
        </Card>
      </div>
      <ListPage<any>
        key={refreshKey}
        title={t('app.attendance_6d1460')}
        description={t('app.members_still_in_the_gym_a4c602')}
        endpoint="/api/v1/admin/attendance?pageSize=50"
        columns={[
          { label: t('app.member_858ba4'), render: (r) => r.member.name },
          { label: t('app.check_in_275d15'), render: (r) => <bdi dir="ltr">{formatDateTime(r.checkInAt)}</bdi> },
          { label: t('app.check_out_377e99'), render: (r) => (r.checkOutAt ? <bdi dir="ltr">{formatDateTime(r.checkOutAt)}</bdi> : t('app.in_gym_bad69b')) },
          {
            label: t('app.actions_06df33'),
            render: (r) =>
              r.checkOutAt ? (
                <span className="text-muted">—</span>
              ) : (
                <RowActions>
                  <SmallButton disabled={checkingOutId === r.id} onClick={() => void checkOut(r)}>
                    {checkingOutId === r.id ? t('app.checking_out_4f4ae2') : t('app.check_out_377e99')}
                  </SmallButton>
                </RowActions>
              ),
          },
        ]}
      />
    </div>
  );
}
