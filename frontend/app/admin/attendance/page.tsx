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

export default function AttendancePage() {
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
      const name = res.data?.member?.name ?? res.data?.name ?? 'Member';
      setNotice(`${name} checked in at ${formatDateTime(res.data?.checkInAt ?? new Date())}.`);
      setQrToken('');
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That code was not accepted.');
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
      setError('Camera is not available here. Type or paste the member code instead.');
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
      setNotice(`${res.data.member?.name ?? 'Member'} checked in at ${formatDateTime(res.data.checkInAt)}.`);
      setMemberId('');
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Check-in failed');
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
      setNotice(`${row.member.name} checked out at ${formatDateTime(res.data.checkOutAt)}.`);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Check-out failed');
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
            {error}
          </p>
        )}
        <Card className="mb-6">
          <h2 className="mb-1 font-bold">Scan a member code</h2>
          <p className="mb-3 text-sm text-muted">Point the camera at the QR code on the member's phone, or type the code under it.</p>
          {cameraOn && <video ref={videoRef} className="mb-3 aspect-video w-full rounded-xl bg-charcoal object-cover" muted playsInline aria-label="Camera preview for QR scanning" />}
          <form onSubmit={(e) => { e.preventDefault(); void scanToken(qrToken); }} className="flex flex-wrap items-end gap-3">
            <div className="min-w-64 flex-1">
              <Label htmlFor="qr-token">Member code</Label>
              <Input id="qr-token" value={qrToken} onChange={(e) => setQrToken(e.target.value)} placeholder="Paste or type the code…" autoComplete="off" />
            </div>
            <Button type="submit" disabled={scanning || !qrToken.trim()}>{scanning ? 'Checking…' : 'Check in with code'}</Button>
            {detectorSupported && (
              <Button type="button" variant="outline" onClick={() => (cameraOn ? stopCamera() : void startCamera())}>
                {cameraOn ? 'Stop camera' : 'Use camera'}
              </Button>
            )}
          </form>
          {!detectorSupported && <p className="mt-2 text-sm text-muted">This browser can't scan with the camera, so type the code instead.</p>}
        </Card>
        <Card>
          <h2 className="mb-3 font-bold">Check in a member</h2>
          <form onSubmit={checkIn} className="flex flex-wrap items-end gap-3">
            <div className="min-w-64 flex-1">
              <Label htmlFor="member">Member</Label>
              <Select
                id="member"
                required
                value={memberId}
                onChange={(e) => setMemberId(e.target.value)}
              >
                <option value="">Choose a member…</option>
                {(members.data?.data ?? []).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} — {m.email}
                  </option>
                ))}
              </Select>
            </div>
            <Button type="submit" disabled={checkingIn}>
              {checkingIn ? 'Checking in…' : 'Check in'}
            </Button>
          </form>
        </Card>
      </div>
      <ListPage<any>
        key={refreshKey}
        title="Attendance"
        description="Members still in the gym have a check-out button on their row."
        endpoint="/api/v1/admin/attendance?pageSize=50"
        columns={[
          { label: 'Member', render: (r) => r.member.name },
          { label: 'Check in', render: (r) => formatDateTime(r.checkInAt) },
          { label: 'Check out', render: (r) => (r.checkOutAt ? formatDateTime(r.checkOutAt) : 'In gym') },
          {
            label: 'Actions',
            render: (r) =>
              r.checkOutAt ? (
                <span className="text-muted">—</span>
              ) : (
                <RowActions>
                  <SmallButton disabled={checkingOutId === r.id} onClick={() => void checkOut(r)}>
                    {checkingOutId === r.id ? 'Checking out…' : 'Check out'}
                  </SmallButton>
                </RowActions>
              ),
          },
        ]}
      />
    </div>
  );
}
