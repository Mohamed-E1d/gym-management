'use client';

import { useEffect, useState } from 'react';
import {
  Checkbox,
  Field,
  FormDialog,
  Input,
  Notice,
  RowActions,
  SmallButton,
  Textarea,
} from '@/components/crud';
import { ListPage } from '@/components/list-page';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { formatMoney } from '@/lib/format';

type Plan = {
  id: string;
  name: string;
  price: string | number;
  durationDays: number;
  description: string | null;
  isActive: boolean;
  isFamily?: boolean;
  maxFamilyMembers?: number | null;
};

const emptyForm = { name: '', price: '', durationDays: '30', description: '', isActive: true, isFamily: false, maxFamilyMembers: '4' };
type PlanForm = typeof emptyForm;

function PlanFields({ form, setForm }: { form: PlanForm; setForm: (form: PlanForm) => void }) {
  return (
    <>
      <Field label="Plan name">
        <Input
          required
          minLength={2}
          placeholder="e.g. Monthly"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Price (EGP)">
          <Input
            required
            type="number"
            min={0}
            step="0.01"
            inputMode="decimal"
            placeholder="500"
            value={form.price}
            onChange={(e) => setForm({ ...form, price: e.target.value })}
          />
        </Field>
        <Field label="Duration (days)" hint="30 for a month, 90 for three months, 365 for a year.">
          <Input
            required
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            value={form.durationDays}
            onChange={(e) => setForm({ ...form, durationDays: e.target.value })}
          />
        </Field>
      </div>
      <Field label="Description" hint="Shown on the public plans page.">
        <Textarea
          placeholder="What's included — gym floor access, classes, guest passes…"
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
        />
      </Field>
      <Checkbox
        label="Family plan"
        checked={form.isFamily}
        onChange={(checked) => setForm({ ...form, isFamily: checked })}
      />
      {form.isFamily && (
        <Field label="Max family members" hint="How many people this one plan covers.">
          <Input type="number" min={2} step={1} inputMode="numeric" required
            value={form.maxFamilyMembers}
            onChange={(e) => setForm({ ...form, maxFamilyMembers: e.target.value })} />
        </Field>
      )}
      <Checkbox
        label="Available for new memberships"
        checked={form.isActive}
        onChange={(checked) => setForm({ ...form, isActive: checked })}
      />
    </>
  );
}

function planPayload(form: PlanForm) {
  const price = Number(form.price);
  if (form.price.trim() === '' || !Number.isFinite(price) || price <= 0) {
    throw new Error('Enter a price above zero.');
  }
  const durationDays = Number(form.durationDays);
  if (!Number.isInteger(durationDays) || durationDays < 1) {
    throw new Error('Duration must be a whole number of days, at least 1.');
  }
  const maxFamilyMembers = Number(form.maxFamilyMembers);
  if (form.isFamily && (!Number.isInteger(maxFamilyMembers) || maxFamilyMembers < 2)) {
    throw new Error('A family plan must cover at least 2 members.');
  }
  return {
    name: form.name.trim(),
    price,
    durationDays,
    description: form.description.trim(),
    isActive: form.isActive,
    isFamily: form.isFamily,
    maxFamilyMembers: form.isFamily ? maxFamilyMembers : null,
  };
}

export default function Page() {
  const [refresh, setRefresh] = useState(0);
  const [notice, setNotice] = useState('');

  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState<PlanForm>(emptyForm);

  const [editing, setEditing] = useState<Plan | null>(null);
  const [editForm, setEditForm] = useState<PlanForm>(emptyForm);

  const [toggling, setToggling] = useState<Plan | null>(null);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  function done(message: string) {
    setNotice(message);
    setRefresh((value) => value + 1);
  }

  return (
    <>
      <Notice>{notice}</Notice>
      <ListPage<Plan>
        key={refresh}
        title="Membership plans"
        description="The plans members can buy. Personal training is sold separately, on top of a membership."
        endpoint="/api/v1/admin/membership-plans"
        actions={
          <Button
            onClick={() => {
              setCreateForm(emptyForm);
              setCreating(true);
            }}
          >
            Add plan
          </Button>
        }
        columns={[
          { label: 'Name', render: (r) => r.name },
          { label: 'Price', render: (r) => formatMoney(r.price) },
          { label: 'Duration', render: (r) => `${r.durationDays} days` },
          { label: 'Type', render: (r) => (r.isFamily ? `Family · up to ${r.maxFamilyMembers ?? '—'}` : 'Individual') },
          {
            label: 'Status',
            render: (r) => <StatusBadge status={r.isActive ? 'ACTIVE' : 'INACTIVE'} />,
          },
          {
            label: 'Actions',
            render: (r) => (
              <RowActions>
                <SmallButton
                  onClick={() => {
                    setEditForm({
                      name: r.name,
                      price: String(Number(r.price)),
                      durationDays: String(r.durationDays),
                      description: r.description ?? '',
                      isActive: r.isActive,
                      isFamily: Boolean(r.isFamily),
                      maxFamilyMembers: String(r.maxFamilyMembers ?? 4),
                    });
                    setEditing(r);
                  }}
                >
                  Edit
                </SmallButton>
                <SmallButton
                  variant={r.isActive ? 'destructive' : 'outline'}
                  onClick={() => setToggling(r)}
                >
                  {r.isActive ? 'Deactivate' : 'Activate'}
                </SmallButton>
              </RowActions>
            ),
          },
        ]}
      />

      <FormDialog
        open={creating}
        title="Add membership plan"
        description="It shows up on the public plans page as soon as it's active."
        submitLabel="Add plan"
        onClose={() => setCreating(false)}
        onSubmit={async () => {
          await api('/api/v1/admin/membership-plans', {
            method: 'POST',
            body: JSON.stringify(planPayload(createForm)),
          });
          done(`The ${createForm.name.trim()} plan was added.`);
        }}
      >
        <PlanFields form={createForm} setForm={setCreateForm} />
      </FormDialog>

      <FormDialog
        open={editing !== null}
        title="Edit membership plan"
        description="Price and duration changes apply to new purchases only — members who already bought this plan keep what they paid for."
        submitLabel="Save changes"
        onClose={() => setEditing(null)}
        onSubmit={async () => {
          if (!editing) return;
          await api(`/api/v1/admin/membership-plans/${editing.id}`, {
            method: 'PATCH',
            body: JSON.stringify(planPayload(editForm)),
          });
          done(`The ${editForm.name.trim()} plan was updated.`);
        }}
      >
        <PlanFields form={editForm} setForm={setEditForm} />
      </FormDialog>

      <FormDialog
        open={toggling !== null}
        title={toggling?.isActive ? 'Deactivate plan' : 'Activate plan'}
        description={
          toggling
            ? toggling.isActive
              ? `New members won't be able to buy the ${toggling.name} plan, and it disappears from the public plans page. Memberships already bought on it keep running until they expire.`
              : `The ${toggling.name} plan becomes available again for new memberships and on the public plans page.`
            : undefined
        }
        submitLabel={toggling?.isActive ? 'Deactivate plan' : 'Activate plan'}
        destructive={toggling?.isActive}
        onClose={() => setToggling(null)}
        onSubmit={async () => {
          if (!toggling) return;
          await api(`/api/v1/admin/membership-plans/${toggling.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ isActive: !toggling.isActive }),
          });
          done(
            toggling.isActive
              ? `The ${toggling.name} plan is deactivated.`
              : `The ${toggling.name} plan is active again.`,
          );
        }}
      >
        <p className="text-sm text-muted">
          Plans are never deleted, so past memberships and payments keep their history.
        </p>
      </FormDialog>
    </>
  );
}
