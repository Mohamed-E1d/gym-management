'use client';

import { useEffect, useState } from 'react';
import {
  Field,
  FormDialog,
  Input,
  Notice,
  RowActions,
  Select,
  SmallButton,
} from '@/components/crud';
import { ListPage } from '@/components/list-page';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useLocale } from '@/lib/i18n';
import { errorText } from '@/components/display';

type Member = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  status: 'ACTIVE' | 'SUSPENDED';
  assignedTrainerId: string | null;
  trainerName: string | null;
  currentMembership: { status: string } | null;
};

type TrainerOption = {
  userId: string;
  acceptingClients: boolean;
  user: { name: string };
};

const emptyForm = { name: '', email: '', password: '', phone: '' };

export default function Page() {
  const { locale, t } = useLocale();
  const [query, setQuery] = useState('');
  const [searchText, setSearchText] = useState('');
  useEffect(() => { const id = setTimeout(() => { setQuery(searchText.trim()); setPage(1); }, 400); return () => clearTimeout(id); }, [searchText]);
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [notice, setNotice] = useState('');
  const [pageError, setPageError] = useState('');

  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState(emptyForm);

  const [editing, setEditing] = useState<Member | null>(null);
  const [editForm, setEditForm] = useState({ name: '', phone: '' });

  const [assigning, setAssigning] = useState<Member | null>(null);
  const [trainers, setTrainers] = useState<TrainerOption[]>([]);
  const [trainerId, setTrainerId] = useState('');
  const [loadingTrainersFor, setLoadingTrainersFor] = useState('');

  const [toggling, setToggling] = useState<Member | null>(null);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  function done(message: string) {
    setNotice(message);
    setPageError('');
    setRefresh((value) => value + 1);
  }

  async function openAssign(member: Member) {
    setPageError('');
    setLoadingTrainersFor(member.id);
    try {
      const result = await api<{ data: TrainerOption[] }>('/api/v1/admin/trainers');
      setTrainers(result.data);
      setTrainerId(member.assignedTrainerId ?? '');
      setAssigning(member);
    } catch (err) {
      setPageError(err instanceof Error ? err.message : t('app.could_not_load_the_trainers_af43a3'));
    } finally {
      setLoadingTrainersFor('');
    }
  }

  return (
    <>
      <Notice>{notice}</Notice>
      {pageError && (
        <p role="alert" className="mb-4 rounded-lg bg-danger/10 px-3 py-2 text-sm font-semibold text-danger-text">
          {errorText(t, locale, pageError)}
        </p>
      )}
      <ListPage<Member>
        key={refresh}
        title={t('app.members_ef5353')}
        description={t('app.member_accounts_their_membership_status_6d0107')}
        endpoint={`/api/v1/admin/members?q=${encodeURIComponent(query)}&page=${page}&pageSize=20`}
        page={page}
        pageSize={20}
        onPageChange={setPage}
        emptyText={query ? t('app.no_members_match_b4838b', { v0: query }) : t('app.no_members_yet_add_the_81f702')}
        actions={
          <>
          <div className="w-56">
            <label htmlFor="member-search" className="sr-only">{t('app.search_members_by_name_email_095454')}</label>
            <Input id="member-search" type="search" placeholder={t('app.search_name_email_phone_55354d')}
              value={searchText} onChange={(e) => setSearchText(e.target.value)} />
          </div>
          <Button
            onClick={() => {
              setCreateForm(emptyForm);
              setCreating(true);
            }}
          >
            {t('app.add_member_9b68ab')}</Button>
          </>
        }
        columns={[
          { label: t('app.name_49ee30'), render: (r) => r.name },
          { label: t('app.email_ce8ae9'), render: (r) => <bdi dir="ltr">{r.email}</bdi> },
          { label: t('app.phone_bcc254'), render: (r) => <bdi dir="ltr">{r.phone || '—'}</bdi> },
          { label: t('app.trainer_6a637f'), render: (r) => r.trainerName || '—' },
          {
            label: t('app.membership_77a3f5'),
            render: (r) => <StatusBadge status={r.currentMembership?.status || 'NONE'} />,
          },
          { label: t('app.account_08bd40'), render: (r) => <StatusBadge status={r.status} /> },
          {
            label: t('app.actions_06df33'),
            render: (r) => (
              <RowActions>
                <SmallButton
                  onClick={() => {
                    setEditForm({ name: r.name, phone: r.phone ?? '' });
                    setEditing(r);
                  }}
                >
                  {t('app.edit_7dce12')}</SmallButton>
                <SmallButton
                  disabled={loadingTrainersFor === r.id}
                  onClick={() => void openAssign(r)}
                >
                  {loadingTrainersFor === r.id ? t('app.loading_5f02f0') : t('app.trainer_6a637f')}
                </SmallButton>
                <SmallButton
                  variant={r.status === 'ACTIVE' ? 'destructive' : 'outline'}
                  onClick={() => setToggling(r)}
                >
                  {r.status === 'ACTIVE' ? t('app.suspend_b3834d') : t('app.reactivate_8e88e8')}
                </SmallButton>
              </RowActions>
            ),
          },
        ]}
      />

      <FormDialog
        open={creating}
        title={t('app.add_member_9b68ab')}
        description={t('app.creates_the_member_s_sign_684508')}
        submitLabel={t('app.add_member_9b68ab')}
        onClose={() => setCreating(false)}
        onSubmit={async () => {
          await api('/api/v1/admin/members', {
            method: 'POST',
            body: JSON.stringify({
              name: createForm.name.trim(),
              email: createForm.email.trim(),
              password: createForm.password,
              ...(createForm.phone.trim() ? { phone: createForm.phone.trim() } : {}),
            }),
          });
          done(t('app.was_added_e472a2', { v0: createForm.name.trim() }));
        }}
      >
        <Field label={t('app.full_name_f11b36')}>
          <Input
            required
            minLength={2}
            autoComplete="name"
            placeholder={t('app.e_g_ahmed_samy_f945ad')}
            value={createForm.name}
            onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
          />
        </Field>
        <Field label={t('app.email_ce8ae9')}>
          <Input
            required
            type="email" dir="ltr" className="text-start"
            autoComplete="email"
            placeholder="name@example.com"
            value={createForm.email}
            onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
          />
        </Field>
        <Field
          label={t('app.password_dc647e')}
          hint={t('app.at_least_8_characters_give_a4e49a')}
        >
          <Input
            required
            type="password"
            minLength={8}
            autoComplete="new-password"
            value={createForm.password}
            onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
          />
        </Field>
        <Field label={t('app.phone_optional_02c934')}>
          <Input
            type="tel" dir="ltr" className="text-start"
            autoComplete="tel"
            placeholder="01xxxxxxxxx"
            value={createForm.phone}
            onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
          />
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
          await api(`/api/v1/admin/members/${editing.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ name: editForm.name.trim(), phone: editForm.phone.trim() }),
          });
          done(t('app.member_details_saved_5cf280'));
        }}
      >
        <Field label={t('app.full_name_f11b36')}>
          <Input
            required
            minLength={2}
            autoComplete="name"
            value={editForm.name}
            onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
          />
        </Field>
        <Field label={t('app.phone_bcc254')}>
          <Input
            type="tel" dir="ltr" className="text-start"
            autoComplete="tel"
            placeholder="01xxxxxxxxx"
            value={editForm.phone}
            onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
          />
        </Field>
      </FormDialog>

      <FormDialog
        open={assigning !== null}
        title={t('app.assign_trainer_018e1d')}
        description={
          assigning
            ? assigning.trainerName
              ? t('app.currently_trains_with_566027', { v0: assigning.name, v1: assigning.trainerName })
              : t('app.doesn_t_have_a_trainer_ea2166', { v0: assigning.name })
            : undefined
        }
        submitLabel={t('app.save_trainer_2daecf')}
        onClose={() => setAssigning(null)}
        onSubmit={async () => {
          if (!assigning) return;
          await api(`/api/v1/admin/members/${assigning.id}/assign-trainer`, {
            method: 'POST',
            body: JSON.stringify({ trainerId: trainerId || null }),
          });
          const chosen = trainers.find((t) => t.userId === trainerId);
          done(
            chosen
              ? t('app.now_trains_with_76acd3', { v0: assigning.name, v1: chosen.user.name })
              : t('app.no_longer_has_an_assigned_2a2870', { v0: assigning.name }),
          );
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
        title={toggling?.status === 'ACTIVE' ? t('app.suspend_member_f53e28') : t('app.reactivate_member_a1ab18')}
        description={
          toggling
            ? toggling.status === 'ACTIVE'
              ? t('app.won_t_be_able_to_c0189b', { v0: toggling.name })
              : t('app.will_be_able_to_check_27ffcb', { v0: toggling.name })
            : undefined
        }
        submitLabel={toggling?.status === 'ACTIVE' ? t('app.suspend_account_ea1194') : t('app.reactivate_account_781119')}
        pendingLabel={t('app.saving_eedf6b')}
        destructive={toggling?.status === 'ACTIVE'}
        onClose={() => setToggling(null)}
        onSubmit={async () => {
          if (!toggling) return;
          const next = toggling.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
          await api(`/api/v1/admin/members/${toggling.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ status: next }),
          });
          done(
            next === 'SUSPENDED'
              ? t('app.s_account_is_suspended_95274f', { v0: toggling.name })
              : t('app.s_account_is_active_again_2c377f', { v0: toggling.name }),
          );
        }}
      >
        <p className="text-sm text-muted">{t('app.you_can_undo_this_at_2a532e')}</p>
      </FormDialog>
    </>
  );
}
