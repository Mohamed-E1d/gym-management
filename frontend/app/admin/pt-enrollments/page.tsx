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
import { useLocale } from '@/lib/i18n';
import { isolate, dataName } from '@/components/display';

// نفس حساب الباك: سعر الحصة × عدد الحصص بعد خصم الباقة — للعرض بس،
// الرقم النهائي بييجي من السيرفر بعد الحفظ.
function packageTotal(sessionPrice: number, pkg: any) {
  return sessionPrice * pkg.sessionCount * (1 - Number(pkg.discountPercent) / 100);
}

export default function PtEnrollmentsPage() {
  const { t } = useLocale();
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
    if (!memberId) throw new Error(t('app.choose_a_member_first_3fdcc6'));
    if (!trainerId) throw new Error(t('app.choose_a_coach_first_d7b1e7'));
    if (!packageId) throw new Error(t('app.choose_a_package_first_4ca1d3'));
    const res = await api<{ data: any }>('/api/v1/admin/pt-enrollments', {
      method: 'POST',
      body: JSON.stringify({ memberId, trainerId, packageId }),
    });
    const member = (members.data?.data ?? []).find((m) => m.id === memberId);
    setMemberId('');
    setTrainerId('');
    setPackageId('');
    refresh(
      `${t('app.created_for_b2617b', { v0: dataName(t, res.data.package?.name) || t('app.pt_package_a8d884'), v1: member?.name ?? t('app.the_member_917808') })} ` +
        `${t('app.with_dffd59', { v0: res.data.trainer?.user?.name ?? t('app.the_coach_d406bc'), v1: formatMoney(res.data.totalPrice) })} ` +
        t('app.valid_until_waiting_for_payment_b24cf3', { v0: formatDate(res.data.endsAt) }),
    );
  }

  async function extend() {
    if (!Number.isInteger(extendDays) || extendDays <= 0) {
      throw new Error(t('app.enter_a_whole_number_of_cea829'));
    }
    const res = await api<{ data: any }>(`/api/v1/admin/pt-enrollments/${extending.id}/extend`, {
      method: 'POST',
      body: JSON.stringify({ days: extendDays }),
    });
    refresh(
      `${t('app.extended_s_package_by_day_83e139', { v0: extending.member.name, v1: extendDays, v2: extendDays === 1 ? '' : 's' })} ` +
        t('app.now_valid_until_dc2503', { v0: formatDate(res.data.endsAt) }),
    );
    setExtending(null);
  }

  return (
    <div>
      <Notice>{notice}</Notice>
      <ListPage<any>
        key={refreshKey}
        title={t('app.pt_enrollments_20b639')}
        endpoint="/api/v1/admin/pt-enrollments?pageSize=50"
        actions={<Button onClick={() => setCreateOpen(true)}>{t('app.new_enrollment_a4c8b8')}</Button>}
        columns={[
          { label: t('app.member_858ba4'), render: (r) => r.member.name },
          { label: t('app.coach_a8cbab'), render: (r) => r.trainer.user.name },
          { label: t('app.package_209802'), render: (r) => dataName(t, r.package.name) },
          { label: t('app.total_96b014'), render: (r) => <bdi dir="ltr">{formatMoney(r.totalPrice)}</bdi> },
          { label: t('app.ends_da22a1'), render: (r) => <bdi dir="ltr">{formatDate(r.endsAt)}</bdi> },
          { label: t('app.status_ec53a8'), render: (r) => <StatusBadge status={r.status} /> },
          {
            label: t('app.actions_06df33'),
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
                    {t('app.extend_3bc026')}</SmallButton>
                </RowActions>
              ),
          },
        ]}
      />

      <FormDialog
        open={createOpen}
        title={t('app.new_pt_enrollment_1e34ed')}
        description={t('app.the_package_starts_as_pending_53af24')}
        submitLabel={t('app.create_enrollment_c25f9f')}
        onClose={() => setCreateOpen(false)}
        onSubmit={create}
      >
        <Field label={t('app.member_858ba4')}>
          <Select required value={memberId} onChange={(e) => setMemberId(e.target.value)}>
            <option value="">{t('app.choose_a_member_de0666')}</option>
            {(members.data?.data ?? []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} — {isolate(m.email)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('app.coach_a8cbab')}>
          <Select required value={trainerId} onChange={(e) => setTrainerId(e.target.value)}>
            <option value="">{t('app.choose_a_coach_264085')}</option>
            {(trainers.data?.data ?? []).map((trainer) => (
              <option key={trainer.userId} value={trainer.userId}>
                {trainer.user.name} — {isolate(formatMoney(trainer.sessionPrice))} {' '}{t('app.session_303dd5')}{trainer.acceptingClients ? '' : ` ${t('app.not_accepting_clients_ff1666')}`}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('app.package_209802')}>
          <Select required value={packageId} onChange={(e) => setPackageId(e.target.value)}>
            <option value="">{t('app.choose_a_package_6e9491')}</option>
            {activePackages.map((p) => (
              <option key={p.id} value={p.id}>
                {dataName(t, p.name)} — {p.sessionCount} {' '}{t('app.sessions_valid_9ac4a0')}{' '}{p.validityDays} {' '}{t('app.days_44fdec')}{Number(p.discountPercent) > 0 ? t('app.off_9d018c', { v0: Number(p.discountPercent) }) : ''}
              </option>
            ))}
          </Select>
        </Field>
        {chosenTrainer && chosenPackage && (
          <p className="rounded-lg bg-background px-3 py-2 text-sm">
            {chosenPackage.sessionCount} {' '}{t('app.sessions_with_8fc4d6')}{' '}{chosenTrainer.user.name} {' '}{t('app.at_7d0db3')}{' '}
            {<bdi dir="ltr">{formatMoney(chosenTrainer.sessionPrice)}</bdi>} {' '}{t('app.each_933dd8')}{Number(chosenPackage.discountPercent) > 0
              ? t('app.minus_b0d107', { v0: Number(chosenPackage.discountPercent) })
              : ''}
            : <strong><bdi dir="ltr">{formatMoney(packageTotal(Number(chosenTrainer.sessionPrice), chosenPackage))}</bdi></strong>{t('app.valid_addce6')}{' '}{chosenPackage.validityDays} {' '}{t('app.days_from_today_17d27a')}</p>
        )}
      </FormDialog>

      <FormDialog
        open={Boolean(extending)}
        title={t('app.extend_package_validity_fa2cfb')}
        description={
          extending
            ? `${t('app.with_061538', { v0: extending.member.name, v1: dataName(t, extending.package.name), v2: extending.trainer.user.name })} ` +
              t('app.currently_ends_418852', { v0: formatDate(extending.endsAt) })
            : undefined
        }
        submitLabel={t('app.extend_3bc026')}
        onClose={() => setExtending(null)}
        onSubmit={extend}
      >
        <Field label={t('app.extra_days_f7bd57')} hint={newEnd ? t('app.new_end_date_1a131b', { v0: formatDate(newEnd) }) : undefined}>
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
