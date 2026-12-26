'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Field,
  FormDialog,
  Input,
  Notice,
  Select,
} from '@/components/crud';
import { Card } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { api, ApiClientError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useLocale } from '@/lib/i18n';
import {
  ActionsMenu,
  apiListAll,
  dashError,
  daysLeft,
  daysLeftText,
  membershipState,
  useTxt,
  type MembershipState,
} from '@/components/dashboard-shared';

type Member = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  status: 'ACTIVE' | 'SUSPENDED';
  assignedTrainerId: string | null;
  trainerName: string | null;
  currentMembership: { status: string; effectiveStatus?: string; endDate?: string; startDate?: string } | null;
};

type TrainerOption = { userId: string; acceptingClients: boolean; user: { name: string } };
type Filter = 'all' | 'active' | 'expiring' | 'expired' | 'none' | 'pending' | 'suspended';

const emptyForm = { name: '', email: '', password: '', phone: '' };
const PAGE_SIZE = 20;

function matchesFilter(m: Member, filter: Filter): boolean {
  const state: MembershipState = membershipState(m.currentMembership);
  switch (filter) {
    case 'all': return true;
    case 'suspended': return m.status === 'SUSPENDED';
    case 'active': return state === 'active' || state === 'expiring' || state === 'frozen';
    case 'expiring': return state === 'expiring';
    case 'expired': return state === 'expired' || state === 'cancelled';
    case 'none': return state === 'none';
    case 'pending': return state === 'pending';
    default: return true;
  }
}

export default function Page() {
  const { locale, t } = useLocale();
  const x = useTxt();
  const router = useRouter();
  const [searchText, setSearchText] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Member[]>([]);
  const [total, setTotal] = useState(0);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [pageError, setPageError] = useState('');

  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState(emptyForm);
  const [editing, setEditing] = useState<Member | null>(null);
  const [editForm, setEditForm] = useState({ name: '', phone: '' });
  const [assigning, setAssigning] = useState<Member | null>(null);
  const [trainers, setTrainers] = useState<TrainerOption[]>([]);
  const [trainerId, setTrainerId] = useState('');
  const [toggling, setToggling] = useState<Member | null>(null);

  useEffect(() => {
    const id = setTimeout(() => { setQuery(searchText.trim()); setPage(1); }, 400);
    return () => clearTimeout(id);
  }, [searchText]);

  // الـAPI ما فيهوش فلتر حالة عضوية، فبنجيب الأعضاء (بحث بالسيرفر) ونفلتر هنا.
  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await apiListAll(`/api/v1/admin/members?q=${encodeURIComponent(query)}`);
      setRows(res.rows);
      setTotal(res.total);
      setTruncated(res.truncated);
    } catch (err) {
      setLoadError(dashError(err, locale));
    } finally { setLoading(false); }
  }, [query, locale]);

  useEffect(() => { void load(); }, [load]);

  const filtered = rows.filter((m) => matchesFilter(m, filter));
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const shown = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const counts: Record<Filter, number> = {
    all: rows.length,
    active: rows.filter((m) => matchesFilter(m, 'active')).length,
    expiring: rows.filter((m) => matchesFilter(m, 'expiring')).length,
    expired: rows.filter((m) => matchesFilter(m, 'expired')).length,
    none: rows.filter((m) => matchesFilter(m, 'none')).length,
    pending: rows.filter((m) => matchesFilter(m, 'pending')).length,
    suspended: rows.filter((m) => matchesFilter(m, 'suspended')).length,
  };

  function done(message: string) {
    setNotice(message);
    setPageError('');
    void load();
  }

  async function openAssign(member: Member) {
    setPageError('');
    try {
      const result = await api<{ data: TrainerOption[] }>('/api/v1/admin/trainers');
      setTrainers(result.data);
      setTrainerId(member.assignedTrainerId ?? '');
      setAssigning(member);
    } catch (err) {
      setPageError(dashError(err, locale));
    }
  }

  const filters: { key: Filter; label: string }[] = [
    { key: 'all', label: x('الكل', 'All') },
    { key: 'active', label: x('عضوية شغالة', 'Active membership') },
    { key: 'expiring', label: x('بيخلصوا ≤٧ أيام', 'Expiring ≤7d') },
    { key: 'expired', label: x('منتهية', 'Expired') },
    { key: 'pending', label: x('مستنية دفع', 'Awaiting payment') },
    { key: 'none', label: x('بدون عضوية', 'No membership') },
    { key: 'suspended', label: x('حساب موقوف', 'Suspended account') },
  ];

  function expiryCell(m: Member) {
    const state = membershipState(m.currentMembership);
    if (!m.currentMembership || state === 'none') {
      return <span className="font-semibold text-danger-text">{x('بدون عضوية', 'No membership')}</span>;
    }
    const left = daysLeft(m.currentMembership.endDate);
    const tone = state === 'expired' || state === 'cancelled'
      ? 'text-danger-text'
      : state === 'expiring' || state === 'pending'
        ? 'text-warning-text'
        : 'text-success-text';
    return (
      <span>
        <span className="flex flex-wrap items-center gap-2">
          <StatusBadge status={m.currentMembership.effectiveStatus ?? m.currentMembership.status} />
          <bdi dir="ltr" className="tabular-nums">{formatDate(m.currentMembership.endDate)}</bdi>
        </span>
        <span className={`mt-0.5 block text-xs font-bold ${tone}`}>
          {state === 'pending'
            ? x('مستنية الدفع عشان تتفعل', 'Awaiting payment to activate')
            : daysLeftText(locale, m.currentMembership.endDate)}
          {left !== null && left >= 0 && left <= 7 && state !== 'pending' ? ` · ${x('جدّد بدري', 'renew soon')}` : ''}
        </span>
      </span>
    );
  }

  function actionsFor(m: Member) {
    return (
      <ActionsMenu
        label={`${x('إجراءات', 'Actions')} ${m.name}`}
        actions={[
          {
            label: x('تجديد / دفع من الاستقبال', 'Renew / pay at reception'),
            onClick: () => router.push('/admin/reception'),
          },
          {
            label: t('app.edit_7dce12'),
            onClick: () => { setEditForm({ name: m.name, phone: m.phone ?? '' }); setEditing(m); },
          },
          { label: x('تعيين مدرب', 'Assign trainer'), onClick: () => void openAssign(m) },
          m.status === 'ACTIVE'
            ? { label: x('إيقاف الحساب…', 'Suspend account…'), danger: true, onClick: () => setToggling(m) }
            : { label: x('إعادة تفعيل الحساب…', 'Reactivate account…'), onClick: () => setToggling(m) },
        ]}
      />
    );
  }

  return (
    <section>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">{t('app.members_ef5353')}</h1>
          <p className="text-muted">{t('app.member_accounts_their_membership_status_6d0107')}</p>
        </div>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <div className="w-56">
            <label htmlFor="member-search" className="sr-only">{t('app.search_members_by_name_email_095454')}</label>
            <Input id="member-search" type="search" placeholder={t('app.search_name_email_phone_55354d')}
              value={searchText} onChange={(e) => setSearchText(e.target.value)} />
          </div>
          <Button onClick={() => { setCreateForm(emptyForm); setCreating(true); }}>
            {t('app.add_member_9b68ab')}
          </Button>
        </div>
      </div>

      <Notice>{notice}</Notice>
      {pageError && (
        <p role="alert" className="mb-4 rounded-lg bg-danger/10 px-3 py-2 text-sm font-semibold text-danger-text">{pageError}</p>
      )}

      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label={x('فلتر الأعضاء', 'Member filter')}>
        {filters.map((f) => (
          <button
            key={f.key}
            type="button"
            role="tab"
            aria-selected={filter === f.key}
            onClick={() => { setFilter(f.key); setPage(1); }}
            className={`min-h-11 rounded-lg px-3 text-sm font-bold ${filter === f.key ? 'bg-primary text-primary-foreground' : 'border border-border bg-surface hover:border-primary'}`}
          >
            {f.label} ({counts[f.key]})
          </button>
        ))}
      </div>
      {truncated && (
        <p className="mb-3 text-sm font-semibold text-warning-text">
          {x(`الفلتر شغال على أول ${rows.length} من ${total} عضو — دوّر بالاسم عشان توصل لأي عضو.`,
            `Filter covers the first ${rows.length} of ${total} members — search by name to reach anyone.`)}
        </p>
      )}

      {loading ? <LoadingState />
        : loadError ? <ErrorState message={loadError} onRetry={() => void load()} />
        : shown.length === 0 ? (
          <EmptyState text={query || filter !== 'all'
            ? x('مفيش أعضاء مطابقين للبحث/الفلتر ده.', 'No members match this search/filter.')
            : t('app.no_members_yet_add_the_81f702')} />
        ) : (
          <>
            <div className="hidden overflow-x-auto rounded-2xl border border-border bg-surface md:block">
              <table className="w-full text-start text-sm">
                <thead>
                  <tr className="border-b border-border text-muted">
                    <th scope="col" className="px-3 py-2.5 text-start font-semibold">{x('العضو', 'Member')}</th>
                    <th scope="col" className="px-3 py-2.5 text-start font-semibold">{x('العضوية والانتهاء', 'Membership & expiry')}</th>
                    <th scope="col" className="px-3 py-2.5 text-start font-semibold">{t('app.trainer_6a637f')}</th>
                    <th scope="col" className="px-3 py-2.5 text-start font-semibold">{t('app.account_08bd40')}</th>
                    <th scope="col" className="px-3 py-2.5 text-start font-semibold">{t('app.actions_06df33')}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((m) => (
                    <tr key={m.id} className="border-b border-border last:border-0 hover:bg-background/60">
                      <td className="px-3 py-2">
                        <p className="font-semibold">{m.name}</p>
                        <p className="text-xs text-muted">
                          <bdi dir="ltr">{m.email}</bdi>
                          {m.phone ? <> · <bdi dir="ltr">{m.phone}</bdi></> : ''}
                        </p>
                      </td>
                      <td className="px-3 py-2">{expiryCell(m)}</td>
                      <td className="px-3 py-2">{m.trainerName || '—'}</td>
                      <td className="px-3 py-2"><StatusBadge status={m.status} /></td>
                      <td className="px-3 py-2">{actionsFor(m)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid gap-2 md:hidden">
              {shown.map((m) => (
                <Card key={m.id} className="flex items-start gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{m.name} <StatusBadge status={m.status} /></p>
                    <p className="truncate text-xs text-muted"><bdi dir="ltr">{m.email}</bdi>{m.phone ? <> · <bdi dir="ltr">{m.phone}</bdi></> : ''}</p>
                    <div className="mt-1">{expiryCell(m)}</div>
                    {m.trainerName && <p className="mt-1 text-xs text-muted">{t('app.trainer_6a637f')}: {m.trainerName}</p>}
                  </div>
                  {actionsFor(m)}
                </Card>
              ))}
            </div>
            {pages > 1 && (
              <nav className="mt-4 flex items-center justify-center gap-3" aria-label={t('app.pagination_cbb815')}>
                <Button variant="outline" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>{t('common.previous')}</Button>
                <span className="text-sm font-semibold tabular-nums">{t('common.page', { page: currentPage, pages })}</span>
                <Button variant="outline" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)}>{t('common.next')}</Button>
              </nav>
            )}
          </>
        )}

      <FormDialog
        open={creating}
        title={t('app.add_member_9b68ab')}
        description={t('app.creates_the_member_s_sign_684508')}
        submitLabel={t('app.add_member_9b68ab')}
        onClose={() => setCreating(false)}
        onSubmit={async () => {
          try {
            await api('/api/v1/admin/members', {
              method: 'POST',
              body: JSON.stringify({
                name: createForm.name.trim(),
                email: createForm.email.trim(),
                password: createForm.password,
                ...(createForm.phone.trim() ? { phone: createForm.phone.trim() } : {}),
              }),
            });
          } catch (err) { throw new Error(dashError(err, locale)); }
          done(`${t('app.was_added_e472a2', { v0: createForm.name.trim() })} ${x('لسه من غير عضوية — اعمله اشتراك ودفع من الاستقبال.', 'No membership yet — set one up with payment at reception.')}`);
        }}
      >
        <Field label={t('app.full_name_f11b36')}>
          <Input required minLength={2} autoComplete="name" placeholder={t('app.e_g_ahmed_samy_f945ad')}
            value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} />
        </Field>
        <Field label={t('app.email_ce8ae9')}>
          <Input required type="email" dir="ltr" className="text-start" autoComplete="email" placeholder="name@example.com"
            value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} />
        </Field>
        <Field label={t('app.password_dc647e')} hint={t('app.at_least_8_characters_give_a4e49a')}>
          <Input required type="password" minLength={8} autoComplete="new-password"
            value={createForm.password} onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })} />
        </Field>
        <Field label={t('app.phone_optional_02c934')}>
          <Input type="tel" dir="ltr" className="text-start" autoComplete="tel" placeholder="01xxxxxxxxx"
            value={createForm.phone} onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })} />
        </Field>
      </FormDialog>

      <FormDialog
        open={editing !== null}
        title={t('app.edit_member_b98778')}
        description={editing ? t('app.email_stays_it_can_t_b377e2', { v0: editing.email }) : undefined}
        submitLabel={t('app.save_changes_daa6b4')}
        onClose={() => setEditing(null)}
        onSubmit={async () => {
          if (!editing) return;
          try {
            await api(`/api/v1/admin/members/${editing.id}`, {
              method: 'PATCH',
              body: JSON.stringify({ name: editForm.name.trim(), phone: editForm.phone.trim() }),
            });
          } catch (err) { throw new Error(dashError(err, locale)); }
          done(t('app.member_details_saved_5cf280'));
        }}
      >
        <Field label={t('app.full_name_f11b36')}>
          <Input required minLength={2} autoComplete="name" value={editForm.name}
            onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} />
        </Field>
        <Field label={t('app.phone_bcc254')}>
          <Input type="tel" dir="ltr" className="text-start" autoComplete="tel" placeholder="01xxxxxxxxx"
            value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} />
        </Field>
      </FormDialog>

      <FormDialog
        open={assigning !== null}
        title={t('app.assign_trainer_018e1d')}
        description={assigning
          ? assigning.trainerName
            ? t('app.currently_trains_with_566027', { v0: assigning.name, v1: assigning.trainerName })
            : t('app.doesn_t_have_a_trainer_ea2166', { v0: assigning.name })
          : undefined}
        submitLabel={t('app.save_trainer_2daecf')}
        onClose={() => setAssigning(null)}
        onSubmit={async () => {
          if (!assigning) return;
          try {
            await api(`/api/v1/admin/members/${assigning.id}/assign-trainer`, {
              method: 'POST',
              body: JSON.stringify({ trainerId: trainerId || null }),
            });
          } catch (err) { throw new Error(dashError(err, locale)); }
          const chosen = trainers.find((tr) => tr.userId === trainerId);
          done(chosen
            ? t('app.now_trains_with_76acd3', { v0: assigning.name, v1: chosen.user.name })
            : t('app.no_longer_has_an_assigned_2a2870', { v0: assigning.name }));
        }}
      >
        <Field label={t('app.trainer_6a637f')}>
          <Select value={trainerId} onChange={(e) => setTrainerId(e.target.value)}>
            <option value="">{t('app.no_trainer_669e5c')}</option>
            {trainers.map((trainer) => (
              <option key={trainer.userId} value={trainer.userId}>
                {trainer.user.name}
                {trainer.acceptingClients ? '' : ` ${t('app.not_accepting_clients_ff1666')}`}
              </option>
            ))}
          </Select>
        </Field>
      </FormDialog>

      <FormDialog
        open={toggling !== null}
        title={toggling?.status === 'ACTIVE' ? x('تأكيد إيقاف الحساب', 'Confirm suspending account') : x('تأكيد إعادة تفعيل الحساب', 'Confirm reactivating account')}
        description={toggling
          ? toggling.status === 'ACTIVE'
            ? x(`${toggling.name} مش هيقدر يسجّل دخول ولا يدخل الجيم ولا يحجز لحد ما تعيد تفعيله. عضويته ومدفوعاته هتفضل زي ما هي.`,
                `${toggling.name} will not be able to sign in, enter the gym or book until you reactivate them. Their membership and payments stay as they are.`)
            : x(`${toggling.name} هيقدر يسجّل دخول ويدخل ويحجز تاني — بشرط عضويته تكون شغالة ومدفوعة.`,
                `${toggling.name} will be able to sign in, enter and book again — as long as their membership is active and paid.`)
          : undefined}
        submitLabel={toggling?.status === 'ACTIVE' ? t('app.suspend_account_ea1194') : t('app.reactivate_account_781119')}
        pendingLabel={t('app.saving_eedf6b')}
        destructive={toggling?.status === 'ACTIVE'}
        onClose={() => setToggling(null)}
        onSubmit={async () => {
          if (!toggling) return;
          const next = toggling.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
          try {
            // endpoint مخصص لإعادة التفعيل/الإيقاف لو موجود، وإلا PATCH الحالة
            try {
              await api(`/api/v1/admin/members/${toggling.id}/${next === 'ACTIVE' ? 'reactivate' : 'suspend'}`, {
                method: 'POST', body: '{}',
              });
            } catch (err) {
              if (!(err instanceof ApiClientError) || err.status !== 404) throw err;
              await api(`/api/v1/admin/members/${toggling.id}`, {
                method: 'PATCH',
                body: JSON.stringify({ status: next }),
              });
            }
          } catch (err) { throw new Error(dashError(err, locale, toggling.name)); }
          done(next === 'SUSPENDED'
            ? x(`اتوقف حساب ${toggling.name} ✓ مش هيقدر يدخل أو يحجز لحد إعادة التفعيل.`, `${toggling.name}’s account is suspended ✓ They cannot enter or book until reactivated.`)
            : x(`اتفعّل حساب ${toggling.name} تاني ✓ يقدر يسجّل دخول ويدخل لو عضويته شغالة.`, `${toggling.name}’s account is active again ✓ They can sign in and enter if their membership is active.`));
          setToggling(null);
        }}
      >
        <p className="text-sm text-muted">{t('app.you_can_undo_this_at_2a532e')}</p>
      </FormDialog>
    </section>
  );
}
