'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState, type FormEvent } from 'react';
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
          <p role="alert" className="mb-4 rounded-lg bg-danger/10 px-3 py-2 text-sm font-semibold text-danger">
            {error}
          </p>
        )}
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
