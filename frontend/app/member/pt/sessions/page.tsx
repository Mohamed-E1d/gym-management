'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { ListPage } from '@/components/list-page';
import { StatusBadge } from '@/components/ui/badge';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';
import { useLocale } from '@/lib/i18n';

export default function Page() {
  const { t } = useLocale();
  return (
    <ListPage<any>
      title={t('app.my_sessions_732e3f')}
      endpoint="/api/v1/member/pt/sessions"
      columns={[
        { label: t('app.coach_a8cbab'), render: (r: any) => r.trainer?.user?.name ?? '—' },
        { label: t('app.start_a6122a'), render: (r: any) => <bdi dir="ltr">{formatDateTime(r.startAt)}</bdi> },
        { label: t('app.status_ec53a8'), render: (r: any) => <StatusBadge status={r.status} /> },
      ]}
    />
  );
}
