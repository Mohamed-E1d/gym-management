'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { ListPage } from '@/components/list-page';
import { StatusBadge } from '@/components/ui/badge';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';
import { useLocale } from '@/lib/i18n';
import { dataName } from '@/components/display';

export default function Page() {
  const { t } = useLocale();
  return (
    <ListPage<any>
      title={t('app.my_clients_cdbb57')}
      endpoint="/api/v1/trainer/clients"
      columns={[
        { label: t('app.member_858ba4'), render: (r: any) => r.member.name },
        { label: t('app.package_209802'), render: (r: any) => dataName(t, r.package.name) },
        { label: t('app.remaining_5a1119'), render: (r: any) => r.remainingSessions },
        { label: t('app.ends_da22a1'), render: (r: any) => <bdi dir="ltr">{formatDate(r.endsAt)}</bdi> },
        { label: t('app.status_ec53a8'), render: (r: any) => <StatusBadge status={r.status} /> },
      ]}
    />
  );
}
