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
} from '@/components/crud';
import { ListPage } from '@/components/list-page';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';

type PtPackage = {
  id: string;
  name: string;
  sessionCount: number;
  validityDays: number;
  discountPercent: string | number;
  durationMinutes: number;
  isActive: boolean;
};

const emptyForm = {
  name: '',
  sessionCount: '8',
  validityDays: '60',
  discountPercent: '0',
  durationMinutes: '60',
  isActive: true,
};
type PackageForm = typeof emptyForm;

function PackageFields({
  form,
  setForm,
}: {
  form: PackageForm;
  setForm: (form: PackageForm) => void;
}) {
  return (
    <>
      <Field label="Package name">
        <Input
          required
          minLength={2}
          placeholder="e.g. 8 sessions"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Sessions included">
          <Input
            required
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            value={form.sessionCount}
            onChange={(e) => setForm({ ...form, sessionCount: e.target.value })}
          />
        </Field>
        <Field label="Valid for (days)" hint="How long the member has to use the sessions.">
          <Input
            required
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            value={form.validityDays}
            onChange={(e) => setForm({ ...form, validityDays: e.target.value })}
          />
        </Field>
        <Field
          label="Discount (%)"
          hint="Taken off the trainer's session price. 0 means full price."
        >
          <Input
            required
            type="number"
            min={0}
            max={90}
            step="0.5"
            inputMode="decimal"
            value={form.discountPercent}
            onChange={(e) => setForm({ ...form, discountPercent: e.target.value })}
          />
        </Field>
        <Field label="Session length (minutes)">
          <Input
            required
            type="number"
            min={1}
            step={5}
            inputMode="numeric"
            value={form.durationMinutes}
            onChange={(e) => setForm({ ...form, durationMinutes: e.target.value })}
          />
        </Field>
      </div>
      <Checkbox
        label="Available for new enrollments"
        checked={form.isActive}
        onChange={(checked) => setForm({ ...form, isActive: checked })}
      />
    </>
  );
}

function wholeNumber(value: string, label: string) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`${label} must be a whole number, at least 1.`);
  }
  return parsed;
}

function packagePayload(form: PackageForm) {
  const discountPercent = Number(form.discountPercent);
  if (form.discountPercent.trim() === '' || !Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 90) {
    throw new Error('Discount must be between 0% and 90%.');
  }
  return {
    name: form.name.trim(),
    sessionCount: wholeNumber(form.sessionCount, 'Sessions included'),
    validityDays: wholeNumber(form.validityDays, 'Validity'),
    discountPercent,
    durationMinutes: wholeNumber(form.durationMinutes, 'Session length'),
    isActive: form.isActive,
  };
}

export default function Page() {
  const [refresh, setRefresh] = useState(0);
  const [notice, setNotice] = useState('');

  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState<PackageForm>(emptyForm);

  const [editing, setEditing] = useState<PtPackage | null>(null);
  const [editForm, setEditForm] = useState<PackageForm>(emptyForm);

  const [toggling, setToggling] = useState<PtPackage | null>(null);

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
      <ListPage<PtPackage>
        key={refresh}
        title="PT packages"
        description="Session bundles members buy on top of their membership. The price comes from each trainer's session price, minus the package discount."
        endpoint="/api/v1/admin/pt-packages"
        actions={
          <Button
            onClick={() => {
              setCreateForm(emptyForm);
              setCreating(true);
            }}
          >
            Add package
          </Button>
        }
        columns={[
          { label: 'Name', render: (r) => r.name },
          { label: 'Sessions', render: (r) => r.sessionCount },
          { label: 'Validity', render: (r) => `${r.validityDays} days` },
          { label: 'Session length', render: (r) => `${r.durationMinutes} min` },
          { label: 'Discount', render: (r) => `${Number(r.discountPercent)}%` },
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
                      sessionCount: String(r.sessionCount),
                      validityDays: String(r.validityDays),
                      discountPercent: String(Number(r.discountPercent)),
                      durationMinutes: String(r.durationMinutes),
                      isActive: r.isActive,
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
        title="Add PT package"
        description="Members pick a trainer first, then one of these packages."
        submitLabel="Add package"
        onClose={() => setCreating(false)}
        onSubmit={async () => {
          await api('/api/v1/admin/pt-packages', {
            method: 'POST',
            body: JSON.stringify(packagePayload(createForm)),
          });
          done(`The ${createForm.name.trim()} package was added.`);
        }}
      >
        <PackageFields form={createForm} setForm={setCreateForm} />
      </FormDialog>

      <FormDialog
        open={editing !== null}
        title="Edit PT package"
        description="Changes apply to new enrollments only — packages members already bought keep their sessions, price, and expiry."
        submitLabel="Save changes"
        onClose={() => setEditing(null)}
        onSubmit={async () => {
          if (!editing) return;
          await api(`/api/v1/admin/pt-packages/${editing.id}`, {
            method: 'PATCH',
            body: JSON.stringify(packagePayload(editForm)),
          });
          done(`The ${editForm.name.trim()} package was updated.`);
        }}
      >
        <PackageFields form={editForm} setForm={setEditForm} />
      </FormDialog>

      <FormDialog
        open={toggling !== null}
        title={toggling?.isActive ? 'Deactivate package' : 'Activate package'}
        description={
          toggling
            ? toggling.isActive
              ? `Members won't be able to buy the ${toggling.name} package anymore. Packages already bought keep their remaining sessions until they expire.`
              : `The ${toggling.name} package becomes available again for new enrollments.`
            : undefined
        }
        submitLabel={toggling?.isActive ? 'Deactivate package' : 'Activate package'}
        destructive={toggling?.isActive}
        onClose={() => setToggling(null)}
        onSubmit={async () => {
          if (!toggling) return;
          await api(`/api/v1/admin/pt-packages/${toggling.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ isActive: !toggling.isActive }),
          });
          done(
            toggling.isActive
              ? `The ${toggling.name} package is deactivated.`
              : `The ${toggling.name} package is active again.`,
          );
        }}
      >
        <p className="text-sm text-muted">
          Packages are never deleted, so past enrollments and payments keep their history.
        </p>
      </FormDialog>
    </>
  );
}
