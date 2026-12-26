'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { LogIn, LogOut, TriangleAlert } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { ListPage } from '@/components/list-page';
import { Notice, RowActions, Select, SmallButton } from '@/components/crud';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/input';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { formatDateTime, formatTime } from '@/lib/format';
import { useLocale } from '@/lib/i18n';
import { isolate } from '@/components/display';
import { Banner, dashError, membershipState, useTxt } from '@/components/dashboard-shared';

type ScanResult = { direction: 'in' | 'out'; name: string; at: string };

export default function AttendancePage() {
  const { locale, t } = useLocale();
  const x = useTxt();
  const members = useApi<{ data: any[] }>('/api/v1/admin/members?pageSize=100');
  const [memberId, setMemberId] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<ScanResult | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkingOutId, setCheckingOutId] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [inside, setInside] = useState<any[]>([]);

  const [qrToken, setQrToken] = useState('');
  const [scanning, setScanning] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorSupported = typeof window !== 'undefined' && 'BarcodeDetector' in window;

  // مين جوه دلوقتي: نفس endpoint الحضور بيرجع currentlyIn
  const loadInside = useCallback(async () => {
    try {
      const res = await api<any>('/api/v1/admin/attendance?pageSize=1');
      setInside(Array.isArray(res.currentlyIn) ? res.currentlyIn : []);
    } catch { /* القائمة اللي تحت هتوري الخطأ */ }
  }, []);
  useEffect(() => { void loadInside(); }, [loadInside, refreshKey]);

  function showResult(direction: 'in' | 'out', name: string, at: string) {
    setResult({ direction, name, at });
    setNotice('');
    setError('');
    setRefreshKey((k) => k + 1);
  }

  async function scanToken(token: string) {
    const clean = token.trim();
    if (!clean) return;
    setNotice(''); setError(''); setResult(null); setScanning(true);
    try {
      // الرد: { action: CHECKED_IN|CHECKED_OUT, data: attendance, member: { name } }
      // قبل كده كنا بنقرأ الاسم من data وبنفترض دخول دايمًا، فالخروج كان بيظهر دخول.
      const res = await api<any>('/api/v1/admin/attendance/scan', {
        method: 'POST', body: JSON.stringify({ qrToken: clean }),
      });
      const name = res.member?.name ?? res.data?.member?.name ?? t('app.member_858ba4');
      const isOut = res.action === 'CHECKED_OUT' || Boolean(res.data?.checkOutAt);
      showResult(
        isOut ? 'out' : 'in',
        name,
        isOut ? (res.data?.checkOutAt ?? new Date().toISOString()) : (res.data?.checkInAt ?? new Date().toISOString()),
      );
      setQrToken('');
    } catch (err) {
      setError(dashError(err, locale));
    } finally { setScanning(false); }
  }

  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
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

  const selectedMember = (members.data?.data ?? []).find((m) => m.id === memberId);
  const selectedState = selectedMember ? membershipState(selectedMember.currentMembership) : null;

  async function checkIn(event: FormEvent) {
    event.preventDefault();
    setNotice(''); setError(''); setResult(null); setCheckingIn(true);
    try {
      const res = await api<{ data: any }>('/api/v1/admin/attendance/check-in', {
        method: 'POST',
        body: JSON.stringify({ memberId }),
      });
      showResult('in', res.data.member?.name ?? selectedMember?.name ?? t('app.member_858ba4'), res.data.checkInAt);
      setMemberId('');
    } catch (err) {
      setError(dashError(err, locale, selectedMember?.name));
    } finally {
      setCheckingIn(false);
    }
  }

  async function checkOut(row: any) {
    setNotice(''); setError(''); setResult(null); setCheckingOutId(row.id);
    try {
      const res = await api<{ data: any }>(`/api/v1/admin/attendance/${row.id}/check-out`, { method: 'POST' });
      showResult('out', row.member?.name ?? t('app.member_858ba4'), res.data.checkOutAt);
    } catch (err) {
      setError(dashError(err, locale, row.member?.name));
    } finally {
      setCheckingOutId('');
    }
  }

  return (
    <div className="grid gap-6">
      <div>
        {result && (
          <div
            role="status"
            className={`mb-4 flex flex-wrap items-center gap-3 rounded-2xl border px-4 py-3 ${result.direction === 'in'
              ? 'border-success/50 bg-success/10 text-success-text'
              : 'border-primary/50 bg-primary/10 text-primary-text'}`}
          >
            {result.direction === 'in' ? <LogIn size={26} aria-hidden /> : <LogOut size={26} aria-hidden />}
            <p className="text-lg font-extrabold">
              {result.name} — {result.direction === 'in' ? x('دخول ✓', 'Checked IN ✓') : x('خروج ✓', 'Checked OUT ✓')}
            </p>
            <p className="ms-auto font-semibold tabular-nums">
              <bdi dir="ltr">{formatTime(result.at)}</bdi>
            </p>
          </div>
        )}
        <Notice>{notice}</Notice>
        {error && (
          <Banner tone="danger">
            <span className="flex flex-wrap items-center gap-2">
              <TriangleAlert size={18} aria-hidden />
              {x('اترفض:', 'Refused:')} {error}
              {/موقوف|suspended/i.test(error) ? (
                <Link href="/admin/members" className="underline">{x('فعّل الحساب من الأعضاء', 'Reactivate from Members')}</Link>
              ) : /عضوية|membership/i.test(error) ? (
                <Link href="/admin/reception" className="underline">{x('جدّد من الاستقبال', 'Renew at reception')}</Link>
              ) : null}
            </span>
          </Banner>
        )}
        <Card className="mb-6">
          <h2 className="mb-1 font-bold">{t('app.scan_a_member_code_47947e')}</h2>
          <p className="mb-3 text-sm text-muted">
            {x('المسح بيسجّل دخول لو العضو بره، وخروج لو لسه جوه — وهنقولك الاتجاه والاسم على طول.',
              'Scanning checks the member in if they are out, and out if they are still inside — we show the name and direction right away.')}
          </p>
          {cameraOn && <video ref={videoRef} className="mb-3 aspect-video w-full rounded-xl bg-charcoal object-cover" muted playsInline aria-label={t('app.camera_preview_for_qr_scanning_1b4611')} />}
          <form onSubmit={(e) => { e.preventDefault(); void scanToken(qrToken); }} className="flex flex-wrap items-end gap-3">
            <div className="min-w-64 flex-1">
              <Label htmlFor="qr-token">{t('app.member_code_eb6e9c')}</Label>
              <Input id="qr-token" dir="ltr" className="text-start" value={qrToken} onChange={(e) => setQrToken(e.target.value)} placeholder={t('app.paste_or_type_the_code_a5197f')} autoComplete="off" />
            </div>
            <Button type="submit" disabled={scanning || !qrToken.trim()}>{scanning ? t('app.checking_cbe701') : x('امسح / سجّل', 'Scan / record')}</Button>
            {detectorSupported && (
              <Button type="button" variant="outline" onClick={() => (cameraOn ? stopCamera() : void startCamera())}>
                {cameraOn ? t('app.stop_camera_135156') : t('app.use_camera_1750e1')}
              </Button>
            )}
          </form>
          {!detectorSupported && <p className="mt-2 text-sm text-muted">{t('app.this_browser_can_t_scan_51e04d')}</p>}
        </Card>

        <Card className="mb-6">
          <h2 className="mb-1 font-bold">{x('مين جوه دلوقتي', 'Who is inside now')} ({inside.length})</h2>
          {inside.length === 0 ? (
            <p className="text-sm text-muted">{x('مفيش حد جوه دلوقتي.', 'Nobody is inside right now.')}</p>
          ) : (
            <ul className="mt-2 grid gap-2">
              {inside.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border px-3 py-2">
                  <span className="grid size-8 place-items-center rounded-full bg-success/15 text-success-text"><LogIn size={16} aria-hidden /></span>
                  <div className="min-w-0">
                    <p className="font-semibold">{row.member?.name ?? '—'}</p>
                    <p className="text-xs text-muted">{x('دخل', 'In since')} <bdi dir="ltr">{formatTime(row.checkInAt)}</bdi>{row.member?.phone ? ` · ${isolate(row.member.phone)}` : ''}</p>
                  </div>
                  <span className="ms-auto">
                    <SmallButton disabled={checkingOutId === row.id} onClick={() => void checkOut(row)}>
                      {checkingOutId === row.id ? t('app.checking_out_4f4ae2') : x('تسجيل خروج', 'Check out')}
                    </SmallButton>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <h2 className="mb-3 font-bold">{t('app.check_in_a_member_8a9747')}</h2>
          <form onSubmit={checkIn} className="flex flex-wrap items-end gap-3">
            <div className="min-w-64 flex-1">
              <Label htmlFor="member">{t('app.member_858ba4')}</Label>
              <Select id="member" required value={memberId} onChange={(e) => setMemberId(e.target.value)}>
                <option value="">{t('app.choose_a_member_de0666')}</option>
                {(members.data?.data ?? []).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} — {isolate(m.email)}
                    {m.status === 'SUSPENDED' ? ` (${x('حساب موقوف', 'suspended')})` : ''}
                    {membershipState(m.currentMembership) === 'expired' || membershipState(m.currentMembership) === 'none'
                      ? ` (${x('مفيش عضوية شغالة', 'no active membership')})` : ''}
                  </option>
                ))}
              </Select>
            </div>
            <Button type="submit" disabled={checkingIn || !memberId}>
              {checkingIn ? t('app.checking_in_f1184c') : t('app.check_in_275d15')}
            </Button>
          </form>
          {selectedMember && (selectedMember.status === 'SUSPENDED' || selectedState === 'expired' || selectedState === 'none' || selectedState === 'pending' || selectedState === 'frozen') && (
            <p role="alert" className="mt-3 rounded-lg bg-warning/10 px-3 py-2 text-sm font-semibold text-warning-text">
              {selectedMember.name}: {selectedMember.status === 'SUSPENDED'
                ? x('الحساب موقوف — الدخول هيترفض لحد إعادة التفعيل من صفحة الأعضاء.', 'account suspended — entry will be refused until reactivated from Members.')
                : x('مفيش عضوية شغالة ومدفوعة — الدخول هيترفض. جدّد الأول من الاستقبال.', 'no active paid membership — entry will be refused. Renew first at reception.')}
              {' '}<Link href="/admin/reception" className="underline">{x('افتح الاستقبال', 'Open reception')}</Link>
            </p>
          )}
        </Card>
      </div>
      <ListPage<any>
        key={refreshKey}
        title={t('app.attendance_6d1460')}
        description={t('app.members_still_in_the_gym_a4c602')}
        endpoint="/api/v1/admin/attendance?pageSize=50"
        columns={[
          { label: t('app.member_858ba4'), render: (r) => r.member?.name ?? '—' },
          {
            label: x('الاتجاه', 'Direction'),
            render: (r) => r.checkOutAt
              ? <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2.5 py-1 text-xs font-bold text-primary-text"><LogOut size={13} aria-hidden />{x('خرج', 'Out')}</span>
              : <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2.5 py-1 text-xs font-bold text-success-text"><LogIn size={13} aria-hidden />{x('لسه جوه', 'Still in')}</span>,
          },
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
