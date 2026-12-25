'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import { ListPage } from '@/components/list-page';
import { Field, FormDialog, Input, Notice, RowActions, Select, SmallButton } from '@/components/crud';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/badge';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { formatDate, formatMoney } from '@/lib/format';

// نفس حساب الباك: سعر الحصة × عدد الحصص بعد خصم الباقة — للعرض بس،
// الرقم النهائي بييجي من السيرفر بعد الحفظ.
function packageTotal(sessionPrice: number, pkg: any) {
  return sessionPrice * pkg.sessionCount * (1 - Number(pkg.discountPercent) / 100);
}

export default function PtEnrollmentsPage() {
  const members = useApi<{ data: any[] }>('/api/v1/admin/members?pageSize=100');
  const trainers = useApi<{ data: any[] }>('/api/v1/admin/trainers');
  const packages = useApi<{ data: any[] }>('/api/v1/admin/pt-packages');
  const activePackages = (packages.data?.data ?? []).filter((p) => p.isActive);

  const [notice, setNotice] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const [createOpen, setCreateOpen] = useState(false);
  const [memberId, setMemberId] = useState('');
  const [trainerId, setTrainerId] = useState('');
  const [packageId, setPackageId] = useState('');

  const [extending, setExtending] = useState<any | null>(null);
  const [days, setDays] = useState('7');

  const chosenTrainer = (trainers.data?.data ?? []).find((t) => t.userId === trainerId);
  const chosenPackage = activePackages.find((p) => p.id === packageId);
  const extendDays = Number(days);
  const newEnd =
    extending && Number.isInteger(extendDays) && extendDays > 0
      ? new Date(new Date(extending.endsAt).getTime() + extendDays * 86_400_000)
      : null;

  function refresh(message: string) {
    setNotice(message);
    setRefreshKey((k) => k + 1);
  }

  async function create() {
    if (!memberId) throw new Error('Choose a member first.');
    if (!trainerId) throw new Error('Choose a coach first.');
    if (!packageId) throw new Error('Choose a package first.');
    const res = await api<{ data: any }>('/api/v1/admin/pt-enrollments', {
      method: 'POST',
      body: JSON.stringify({ memberId, trainerId, packageId }),
    });
    const member = (members.data?.data ?? []).find((m) => m.id === memberId);
    setMemberId('');
    setTrainerId('');
    setPackageId('');
    refresh(
      `${res.data.package?.name ?? 'PT package'} created for ${member?.name ?? 'the member'} ` +
        `with ${res.data.trainer?.user?.name ?? 'the coach'} — ${formatMoney(res.data.totalPrice)}, ` +
        `valid until ${formatDate(res.data.endsAt)}, waiting for payment.`,
    );
  }

  async function extend() {
    if (!Number.isInteger(extendDays) || extendDays <= 0) {
      throw new Error('Enter a whole number of days, at least 1.');
    }
    const res = await api<{ data: any }>(`/api/v1/admin/pt-enrollments/${extending.id}/extend`, {
      method: 'POST',
      body: JSON.stringify({ days: extendDays }),
    });
    refresh(
      `Extended ${extending.member.name}'s package by ${extendDays} day${extendDays === 1 ? '' : 's'} — ` +
        `now valid until ${formatDate(res.data.endsAt)}.`,
    );
    setExtending(null);
  }

  return (
    <div>
      <Notice>{notice}</Notice>
      <ListPage<any>
        key={refreshKey}
        title="PT enrollments"
        endpoint="/api/v1/admin/pt-enrollments?pageSize=50"
        actions={<Button onClick={() => setCreateOpen(true)}>New enrollment</Button>}
        columns={[
          { label: 'Member', render: (r) => r.member.name },
          { label: 'Coach', render: (r) => r.trainer.user.name },
          { label: 'Package', render: (r) => r.package.name },
          { label: 'Total', render: (r) => formatMoney(r.totalPrice) },
          { label: 'Ends', render: (r) => formatDate(r.endsAt) },
          { label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
          {
            label: 'Actions',
            render: (r) =>
              r.status === 'CANCELLED' ? (
                <span className="text-muted">—</span>
              ) : (
                <RowActions>
                  <SmallButton
                    onClick={() => {
                      setExtending(r);
                      setDays('7');
                    }}
                  >
                    Extend
                  </SmallButton>
                </RowActions>
              ),
          },
        ]}
      />

      <FormDialog
        open={createOpen}
        title="New PT enrollment"
        description="The package starts as pending payment until you record the payment."
        submitLabel="Create enrollment"
        onClose={() => setCreateOpen(false)}
        onSubmit={create}
      >
        <Field label="Member">
          <Select required value={memberId} onChange={(e) => setMemberId(e.target.value)}>
            <option value="">Choose a member…</option>
            {(members.data?.data ?? []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} — {m.email}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Coach">
          <Select required value={trainerId} onChange={(e) => setTrainerId(e.target.value)}>
            <option value="">Choose a coach…</option>
            {(trainers.data?.data ?? []).map((t) => (
              <option key={t.userId} value={t.userId}>
                {t.user.name} — {formatMoney(t.sessionPrice)} / session
                {t.acceptingClients ? '' : ' (not accepting clients)'}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Package">
          <Select required value={packageId} onChange={(e) => setPackageId(e.target.value)}>
            <option value="">Choose a package…</option>
            {activePackages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} — {p.sessionCount} sessions, valid {p.validityDays} days
                {Number(p.discountPercent) > 0 ? `, ${Number(p.discountPercent)}% off` : ''}
              </option>
            ))}
          </Select>
        </Field>
        {chosenTrainer && chosenPackage && (
          <p className="rounded-lg bg-background px-3 py-2 text-sm">
            {chosenPackage.sessionCount} sessions with {chosenTrainer.user.name} at{' '}
            {formatMoney(chosenTrainer.sessionPrice)} each
            {Number(chosenPackage.discountPercent) > 0
              ? `, minus ${Number(chosenPackage.discountPercent)}%`
              : ''}
            : <strong>{formatMoney(packageTotal(Number(chosenTrainer.sessionPrice), chosenPackage))}</strong>,
            valid {chosenPackage.validityDays} days from today.
          </p>
        )}
      </FormDialog>

      <FormDialog
        open={Boolean(extending)}
        title="Extend package validity"
        description={
          extending
            ? `${extending.member.name} — ${extending.package.name} with ${extending.trainer.user.name}, ` +
              `currently ends ${formatDate(extending.endsAt)}.`
            : undefined
        }
        submitLabel="Extend"
        onClose={() => setExtending(null)}
        onSubmit={extend}
      >
        <Field label="Extra days" hint={newEnd ? `New end date: ${formatDate(newEnd)}` : undefined}>
          <Input
            type="number"
            min={1}
            step={1}
            required
            value={days}
            onChange={(e) => setDays(e.target.value)}
          />
        </Field>
      </FormDialog>
    </div>
  );
}
