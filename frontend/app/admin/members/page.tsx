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
      setPageError(err instanceof Error ? err.message : 'Could not load the trainers list.');
    } finally {
      setLoadingTrainersFor('');
    }
  }

  return (
    <>
      <Notice>{notice}</Notice>
      {pageError && (
        <p role="alert" className="mb-4 rounded-lg bg-danger/10 px-3 py-2 text-sm font-semibold text-danger-text">
          {pageError}
        </p>
      )}
      <ListPage<Member>
        key={refresh}
        title="Members"
        description="Member accounts, their membership status, and who trains them."
        endpoint={`/api/v1/admin/members?q=${encodeURIComponent(query)}&page=${page}&pageSize=20`}
        page={page}
        pageSize={20}
        onPageChange={setPage}
        emptyText={query ? `No members match “${query}”.` : 'No members yet. Add the first one.'}
        actions={
          <>
          <div className="w-56">
            <label htmlFor="member-search" className="sr-only">Search members by name, email or phone</label>
            <Input id="member-search" type="search" placeholder="Search name, email, phone…"
              value={searchText} onChange={(e) => setSearchText(e.target.value)} />
          </div>
          <Button
            onClick={() => {
              setCreateForm(emptyForm);
              setCreating(true);
            }}
          >
            Add member
          </Button>
          </>
        }
        columns={[
          { label: 'Name', render: (r) => r.name },
          { label: 'Email', render: (r) => r.email },
          { label: 'Phone', render: (r) => r.phone || '—' },
          { label: 'Trainer', render: (r) => r.trainerName || '—' },
          {
            label: 'Membership',
            render: (r) => <StatusBadge status={r.currentMembership?.status || 'NONE'} />,
          },
          { label: 'Account', render: (r) => <StatusBadge status={r.status} /> },
          {
            label: 'Actions',
            render: (r) => (
              <RowActions>
                <SmallButton
                  onClick={() => {
                    setEditForm({ name: r.name, phone: r.phone ?? '' });
                    setEditing(r);
                  }}
                >
                  Edit
                </SmallButton>
                <SmallButton
                  disabled={loadingTrainersFor === r.id}
                  onClick={() => void openAssign(r)}
                >
                  {loadingTrainersFor === r.id ? 'Loading…' : 'Trainer'}
                </SmallButton>
                <SmallButton
                  variant={r.status === 'ACTIVE' ? 'destructive' : 'outline'}
                  onClick={() => setToggling(r)}
                >
                  {r.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}
                </SmallButton>
              </RowActions>
            ),
          },
        ]}
      />

      <FormDialog
        open={creating}
        title="Add member"
        description="Creates the member's sign-in account. You can add a membership for them afterwards."
        submitLabel="Add member"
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
          done(`${createForm.name.trim()} was added.`);
        }}
      >
        <Field label="Full name">
          <Input
            required
            minLength={2}
            autoComplete="name"
            placeholder="e.g. Ahmed Samy"
            value={createForm.name}
            onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
          />
        </Field>
        <Field label="Email">
          <Input
            required
            type="email"
            autoComplete="email"
            placeholder="name@example.com"
            value={createForm.email}
            onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
          />
        </Field>
        <Field
          label="Password"
          hint="At least 8 characters. Give it to the member so they can sign in, and ask them to change it."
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
        <Field label="Phone (optional)">
          <Input
            type="tel"
            autoComplete="tel"
            placeholder="01xxxxxxxxx"
            value={createForm.phone}
            onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
          />
        </Field>
      </FormDialog>

      <FormDialog
        open={editing !== null}
        title="Edit member"
        description={editing ? `Email stays ${editing.email} — it can't be changed here.` : undefined}
        submitLabel="Save changes"
        onClose={() => setEditing(null)}
        onSubmit={async () => {
          if (!editing) return;
          await api(`/api/v1/admin/members/${editing.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ name: editForm.name.trim(), phone: editForm.phone.trim() }),
          });
          done('Member details saved.');
        }}
      >
        <Field label="Full name">
          <Input
            required
            minLength={2}
            autoComplete="name"
            value={editForm.name}
            onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
          />
        </Field>
        <Field label="Phone">
          <Input
            type="tel"
            autoComplete="tel"
            placeholder="01xxxxxxxxx"
            value={editForm.phone}
            onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
          />
        </Field>
      </FormDialog>

      <FormDialog
        open={assigning !== null}
        title="Assign trainer"
        description={
          assigning
            ? assigning.trainerName
              ? `${assigning.name} currently trains with ${assigning.trainerName}.`
              : `${assigning.name} doesn't have a trainer yet.`
            : undefined
        }
        submitLabel="Save trainer"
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
              ? `${assigning.name} now trains with ${chosen.user.name}.`
              : `${assigning.name} no longer has an assigned trainer.`,
          );
        }}
      >
        <Field label="Trainer">
          <Select value={trainerId} onChange={(e) => setTrainerId(e.target.value)}>
            <option value="">No trainer</option>
            {trainers.map((trainer) => (
              <option key={trainer.userId} value={trainer.userId}>
                {trainer.user.name}
                {trainer.acceptingClients ? '' : ' (not accepting clients)'}
              </option>
            ))}
          </Select>
        </Field>
      </FormDialog>

      <FormDialog
        open={toggling !== null}
        title={toggling?.status === 'ACTIVE' ? 'Suspend member' : 'Reactivate member'}
        description={
          toggling
            ? toggling.status === 'ACTIVE'
              ? `${toggling.name} won't be able to check in while the account is suspended. Their membership and payment history stay as they are.`
              : `${toggling.name} will be able to check in again, as long as their membership is active and paid.`
            : undefined
        }
        submitLabel={toggling?.status === 'ACTIVE' ? 'Suspend account' : 'Reactivate account'}
        pendingLabel="Saving…"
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
              ? `${toggling.name}'s account is suspended.`
              : `${toggling.name}'s account is active again.`,
          );
        }}
      >
        <p className="text-sm text-muted">You can undo this at any time from the members list.</p>
      </FormDialog>
    </>
  );
}
