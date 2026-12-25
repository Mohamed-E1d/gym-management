'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import { ListPage } from '@/components/list-page';
import { Select } from '@/components/crud';
import { StatusBadge } from '@/components/ui/badge';
import { formatDate, formatMoney } from '@/lib/format';
import { useLocale } from '@/lib/i18n';

export default function CommissionsPage() {
  const { t } = useLocale();
  const [status, setStatus] = useState('');
  const endpoint = `/api/v1/admin/commissions?pageSize=50${status ? `&status=${status}` : ''}`;

  return (
    <ListPage<any>
      key={endpoint}
      title={t('app.commissions_62cc48')}
      description={t('app.what_each_coach_earned_from_dd1004')}
      endpoint={endpoint}
      actions={
        <div className="w-44">
          <label htmlFor="commission-status" className="sr-only">
            {t('app.filter_by_status_5dd5cd')}</label>
          <Select id="commission-status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">{t('app.all_statuses_96e3d3')}</option>
            <option value="PENDING">{t('app.pending_2d13df')}</option>
            <option value="PAID">{t('app.paid_e0010a')}</option>
          </Select>
        </div>
      }
      columns={[
        { label: t('app.coach_a8cbab'), render: (r) => r.trainer.user.name },
        { label: t('app.member_858ba4'), render: (r) => r.session.member.name },
        { label: t('app.date_447497'), render: (r) => <bdi dir="ltr">{formatDate(r.createdAt)}</bdi> },
        { label: t('app.amount_b2f406'), render: (r) => <bdi dir="ltr">{formatMoney(r.amount)}</bdi> },
        { label: t('app.rate_dcb66f'), render: (r) => <bdi dir="ltr">{t('app.percent', { v0: Number(r.rateSnapshot) })}</bdi> },
        { label: t('app.status_ec53a8'), render: (r) => <StatusBadge status={r.status} /> },
      ]}
    />
  );
}
