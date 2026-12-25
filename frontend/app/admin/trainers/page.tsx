'use client';

import { useEffect, useState } from 'react';
import {
  Checkbox,
  Field,
  FormDialog,
  Input,
  Notice,
  RowActions,
  Select,
  SmallButton,
  Textarea,
} from '@/components/crud';
import { ListPage } from '@/components/list-page';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { formatMoney } from '@/lib/format';

// Trainer rows are keyed by userId in the API; `id` only satisfies the
// shared list component, which expects one.
type Trainer = {
  id: string;
  userId: string;
  specialization: string | null;
  experienceYears: number;
  certifications: string | null;
  bio: string | null;
  sessionPrice: string | number;
  maxActiveClients: number;
  acceptingClients: boolean;
  commissionRate: string | number;
  user: { name: string; email: string; status: string };
};

type AvailabilityWindow = { weekday: number; startTime: string; endTime: string };

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const emptyForm = {
  name: '',
  email: '',
  password: '',
  specialization: '',
  experienceYears: '0',
  certifications: '',
  bio: '',
  sessionPrice: '',
  maxActiveClients: '20',
  commissionRate: '40',
  acceptingClients: true,
};

type TrainerForm = typeof emptyForm;

function parseNumber(value: string, label: string, { min, max, whole = false }: { min: number; max?: number; whole?: boolean }) {
  const parsed = Number(value);
  if (value.trim() === '' || !Number.isFinite(parsed) || parsed < min || (max !== undefined && parsed > max)) {
    throw new Error(
      max !== undefined
        ? `${label} must be between ${min} and ${max}.`
        : `${label} must be ${min > 0 ? `at least ${min}` : `${min} or more`}.`,
    );
  }
  return whole ? Math.trunc(parsed) : parsed;
}

function profilePayload(form: TrainerForm) {
  return {
    specialization: form.specialization.trim(),
    experienceYears: parseNumber(form.experienceYears, 'Experience', { min: 0, whole: true }),
    certifications: form.certifications.trim(),
    bio: form.bio.trim(),
    sessionPrice: parseNumber(form.sessionPrice, 'Session price', { min: 0.01 }),
    maxActiveClients: parseNumber(form.maxActiveClients, 'Max active clients', { min: 1, whole: true }),
    commissionRate: parseNumber(form.commissionRate, 'Commission rate', { min: 0, max: 100 }),
  };
}

function ProfileFields({
  form,
  setForm,
}: {
  form: TrainerForm;
  setForm: (form: TrainerForm) => void;
}) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Specialization">
          <Input
            placeholder="e.g. Strength & conditioning"
            value={form.specialization}
            onChange={(e) => setForm({ ...form, specialization: e.target.value })}
          />
        </Field>
        <Field label="Experience (years)">
          <Input
            required
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            value={form.experienceYears}
            onChange={(e) => setForm({ ...form, experienceYears: e.target.value })}
          />
        </Field>
      </div>
      <Field label="Certifications">
        <Input
          placeholder="e.g. ISSA CPT, CPR/AED"
          value={form.certifications}
          onChange={(e) => setForm({ ...form, certifications: e.target.value })}
        />
      </Field>
      <Field label="Bio" hint="Shown on the trainer's public profile.">
        <Textarea
          placeholder="A couple of lines about their coaching style and who they work best with."
          value={form.bio}
          onChange={(e) => setForm({ ...form, bio: e.target.value })}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Session price (EGP)">
          <Input
            required
            type="number"
            min={0}
            step="0.01"
            inputMode="decimal"
            placeholder="400"
            value={form.sessionPrice}
            onChange={(e) => setForm({ ...form, sessionPrice: e.target.value })}
          />
        </Field>
        <Field label="Max active clients">
          <Input
            required
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            value={form.maxActiveClients}
            onChange={(e) => setForm({ ...form, maxActiveClients: e.target.value })}
          />
        </Field>
        <Field label="Commission (%)">
          <Input
            required
            type="number"
            min={0}
            max={100}
            step="0.5"
            inputMode="decimal"
            value={form.commissionRate}
            onChange={(e) => setForm({ ...form, commissionRate: e.target.value })}
          />
        </Field>
      </div>
    </>
  );
}

export default function Page() {
  const [refresh, setRefresh] = useState(0);
  const [notice, setNotice] = useState('');
  const [pageError, setPageError] = useState('');

  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState<TrainerForm>(emptyForm);

  const [editing, setEditing] = useState<Trainer | null>(null);
  const [editForm, setEditForm] = useState<TrainerForm>(emptyForm);

  const [hoursFor, setHoursFor] = useState<Trainer | null>(null);
  const [windows, setWindows] = useState<AvailabilityWindow[]>([]);
  const [loadingHoursFor, setLoadingHoursFor] = useState('');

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

  async function openHours(trainer: Trainer) {
    setPageError('');
    setLoadingHoursFor(trainer.userId);
    try {
      const result = await api<{ data: AvailabilityWindow[] }>(
        `/api/v1/admin/trainers/${trainer.userId}/availability`,
      );
      setWindows(
        result.data.map((w) => ({ weekday: w.weekday, startTime: w.startTime, endTime: w.endTime })),
      );
      setHoursFor(trainer);
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Could not load the availability hours.');
    } finally {
      setLoadingHoursFor('');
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
      <ListPage<Trainer>
        key={refresh}
        title="Trainers"
        description="Trainer profiles, session prices, and how many clients each one can take."
        endpoint="/api/v1/admin/trainers"
        actions={
          <Button
            onClick={() => {
              setCreateForm(emptyForm);
              setCreating(true);
            }}
          >
            Add trainer
          </Button>
        }
        columns={[
          { label: 'Name', render: (r) => r.user.name },
          { label: 'Specialization', render: (r) => r.specialization || '—' },
          { label: 'Experience', render: (r) => `${r.experienceYears} yrs` },
          { label: 'Session price', render: (r) => formatMoney(r.sessionPrice) },
          { label: 'Capacity', render: (r) => r.maxActiveClients },
          { label: 'Commission', render: (r) => `${Number(r.commissionRate)}%` },
          { label: 'Accepting', render: (r) => (r.acceptingClients ? 'Yes' : 'No') },
          {
            label: 'Actions',
            render: (r) => (
              <RowActions>
                <SmallButton
                  onClick={() => {
                    setEditForm({
                      ...emptyForm,
                      specialization: r.specialization ?? '',
                      experienceYears: String(r.experienceYears),
                      certifications: r.certifications ?? '',
                      bio: r.bio ?? '',
                      sessionPrice: String(Number(r.sessionPrice)),
                      maxActiveClients: String(r.maxActiveClients),
                      commissionRate: String(Number(r.commissionRate)),
                      acceptingClients: r.acceptingClients,
                    });
                    setEditing(r);
                  }}
                >
                  Edit
                </SmallButton>
                <SmallButton
                  disabled={loadingHoursFor === r.userId}
                  onClick={() => void openHours(r)}
                >
                  {loadingHoursFor === r.userId ? 'Loading…' : 'Hours'}
                </SmallButton>
              </RowActions>
            ),
          },
        ]}
      />

      <FormDialog
        open={creating}
        title="Add trainer"
        description="Creates the trainer's sign-in account and public profile. You can set their weekly hours right after."
        submitLabel="Add trainer"
        onClose={() => setCreating(false)}
        onSubmit={async () => {
          await api('/api/v1/admin/trainers', {
            method: 'POST',
            body: JSON.stringify({
              name: createForm.name.trim(),
              email: createForm.email.trim(),
              password: createForm.password,
              ...profilePayload(createForm),
            }),
          });
          done(`${createForm.name.trim()} was added. Set their weekly hours from the Hours button.`);
        }}
      >
        <Field label="Full name">
          <Input
            required
            minLength={2}
            autoComplete="name"
            placeholder="e.g. Karim Adel"
            value={createForm.name}
            onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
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
          <Field label="Password" hint="At least 8 characters.">
            <Input
              required
              type="password"
              minLength={8}
              autoComplete="new-password"
              value={createForm.password}
              onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
            />
          </Field>
        </div>
        <ProfileFields form={createForm} setForm={setCreateForm} />
      </FormDialog>

      <FormDialog
        open={editing !== null}
        title="Edit trainer"
        description={
          editing
            ? `${editing.user.name} (${editing.user.email}). Price and commission changes apply to new PT packages, not ones already sold.`
            : undefined
        }
        submitLabel="Save changes"
        onClose={() => setEditing(null)}
        onSubmit={async () => {
          if (!editing) return;
          await api(`/api/v1/admin/trainers/${editing.userId}`, {
            method: 'PATCH',
            body: JSON.stringify({
              ...profilePayload(editForm),
              acceptingClients: editForm.acceptingClients,
            }),
          });
          done(`${editing.user.name}'s profile was updated.`);
        }}
      >
        <ProfileFields form={editForm} setForm={setEditForm} />
        <Checkbox
          label="Accepting new clients"
          checked={editForm.acceptingClients}
          onChange={(checked) => setEditForm({ ...editForm, acceptingClients: checked })}
        />
      </FormDialog>

      <FormDialog
        open={hoursFor !== null}
        title="Weekly hours"
        description={
          hoursFor
            ? `When members can book PT sessions with ${hoursFor.user.name}. Times are Africa/Cairo; days with no hours are days off.`
            : undefined
        }
        submitLabel="Save hours"
        onClose={() => setHoursFor(null)}
        onSubmit={async () => {
          if (!hoursFor) return;
          for (const window of windows) {
            if (!window.startTime || !window.endTime) {
              throw new Error('Fill in both a start and an end time for every row, or remove the row.');
            }
            if (window.endTime <= window.startTime) {
              throw new Error(`On ${days[window.weekday]}, the end time has to be after the start time.`);
            }
          }
          await api(`/api/v1/admin/trainers/${hoursFor.userId}/availability`, {
            method: 'PUT',
            body: JSON.stringify({ windows }),
          });
          done(`Weekly hours saved for ${hoursFor.user.name}.`);
        }}
      >
        {windows.length === 0 && (
          <p className="text-sm text-muted">
            No hours set yet, so members can't book sessions with this trainer. Add the first
            working hours below.
          </p>
        )}
        {windows.map((window, index) => (
          <div
            key={index}
            className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1fr_auto_auto_auto]"
          >
            <Field label={index === 0 ? 'Day' : ' '}>
              <Select
                aria-label="Day"
                value={window.weekday}
                onChange={(e) =>
                  setWindows(
                    windows.map((w, i) =>
                      i === index ? { ...w, weekday: Number(e.target.value) } : w,
                    ),
                  )
                }
              >
                {days.map((day, weekday) => (
                  <option key={day} value={weekday}>
                    {day}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={index === 0 ? 'From' : ' '}>
              <Input
                type="time"
                aria-label={`${days[window.weekday]} start time`}
                value={window.startTime}
                onChange={(e) =>
                  setWindows(
                    windows.map((w, i) => (i === index ? { ...w, startTime: e.target.value } : w)),
                  )
                }
              />
            </Field>
            <Field label={index === 0 ? 'To' : ' '}>
              <Input
                type="time"
                aria-label={`${days[window.weekday]} end time`}
                value={window.endTime}
                onChange={(e) =>
                  setWindows(
                    windows.map((w, i) => (i === index ? { ...w, endTime: e.target.value } : w)),
                  )
                }
              />
            </Field>
            <SmallButton
              variant="ghost"
              onClick={() => setWindows(windows.filter((_, i) => i !== index))}
            >
              Remove
            </SmallButton>
          </div>
        ))}
        <div>
          <SmallButton
            onClick={() =>
              setWindows([...windows, { weekday: 6, startTime: '10:00', endTime: '22:00' }])
            }
          >
            Add hours
          </SmallButton>
          <p className="mt-2 text-xs text-muted">
            Split shifts are fine — add a second row for the same day, for example a morning and an
            evening block.
          </p>
        </div>
      </FormDialog>
    </>
  );
}
