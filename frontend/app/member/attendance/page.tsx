'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { ListPage } from '@/components/list-page';
import { MemberQrCard } from '@/components/member-qr';
import { formatDateTime } from '@/lib/format';
import { useLocale } from '@/lib/i18n';

export default function Page() {
  const { t } = useLocale();
  return (
    <div className="grid gap-2">
      <MemberQrCard />
      <ListPage<any>
        title={t('app.attendance_6d1460')}
        description={t('app.your_check_ins_at_the_2ec0e6')}
        endpoint="/api/v1/member/attendance"
        emptyText={t('app.no_visits_yet_your_first_43babe')}
        columns={[
          { label: t('app.check_in_275d15'), render: (r: any) => <bdi dir="ltr">{formatDateTime(r.checkInAt)}</bdi> },
          { label: t('app.check_out_377e99'), render: (r: any) => (r.checkOutAt ? <bdi dir="ltr">{formatDateTime(r.checkOutAt)}</bdi> : t('app.still_in_the_gym_f75e19')) },
        ]}
      />
    </div>
  );
}
