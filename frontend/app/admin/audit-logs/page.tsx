'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { ListPage } from '@/components/list-page';
import { formatDate, formatDateTime } from '@/lib/format';
import { useLocale } from '@/lib/i18n';
import { dataName, enumText, isolate, statementText, type Translate } from '@/components/display';
import type { Locale } from '@/lib/i18n';

function enumKey(value: unknown): string {
  return String(value ?? '')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[\s-]+/g, '_')
    .toUpperCase();
}

function detailsText(r: any, t: Translate, locale: Locale): string {
  const d = r.after ?? r.details ?? r.metadata ?? r.changes ?? r.payload;
  if (!d) return '—';
  if (typeof d === 'string') return d;
  const entries = Object.entries(d).filter(([, v]) => v !== null && v !== undefined && typeof v !== 'object');
  if (!entries.length) return '—';
  return entries
    .map(([k, v]) => {
      const label = enumText(t, enumKey(k));
      const value =
        typeof v === 'boolean'
          ? enumText(t, v ? 'TRUE' : 'FALSE')
          : typeof v === 'string' && /^[A-Z][A-Z_]*$/.test(v)
            ? enumText(t, v)
            : typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)
              ? formatDateTime(v)
              : typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
                ? formatDate(v)
                : typeof v === 'string' && locale === 'ar'
                  // قيم نصية زي اسم خطة أو sandbox: تترجم المعروف منها
                  ? statementText(t, locale, dataName(t, v))
                  : isolate(String(v));
      return `${label}: ${value}`;
    })
    .join(' · ');
}

export default function Page() {
  const { t, locale } = useLocale();
  return (
    <ListPage<any>
      title={t('app.audit_logs_85400d')}
      description={t('app.who_did_what_and_when_75505f')}
      endpoint="/api/v1/admin/audit-logs?pageSize=50"
      emptyText={t('app.no_sensitive_actions_recorded_yet_258e89')}
      columns={[
        { label: t('app.when_4e97ae'), render: (r: any) => <bdi dir="ltr">{formatDateTime(r.createdAt)}</bdi> },
        { label: t('app.actor_1cc846'), render: (r: any) => r.actor?.name ?? r.actorName ?? r.user?.name ?? t('app.system_a45da9') },
        { label: t('app.action_004bf6'), render: (r: any) => <span className="font-semibold">{enumText(t, enumKey(r.action))}</span> },
        { label: t('app.entity_1a434b'), render: (r: any) => `${enumText(t, enumKey(r.entity ?? r.entityType))}${r.entityId ? ` · ${isolate(String(r.entityId).slice(0, 8))}` : ''}` },
        { label: t('app.details_3ec365'), render: (r: any) => <span className="text-muted">{detailsText(r, t, locale)}</span> },
      ]}
    />
  );
}
