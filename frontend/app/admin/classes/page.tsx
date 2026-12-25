'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import { Checkbox, Field, FormDialog, Input, Notice, RowActions, Select, SmallButton, Textarea } from '@/components/crud';
import { ListPage } from '@/components/list-page';
import { classTrainerName, classWhen } from '@/components/public-sections';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { WEEKDAYS_EN } from '@/lib/format';
import { useLocale } from '@/lib/i18n';

const empty = { name: '', trainerId: '', weekday: '6', startTime: '18:00', endTime: '19:00', capacity: '20', description: '', isActive: true };
type Form = typeof empty;

function ClassFields({ form, setForm, trainers }: { form: Form; setForm: (f: Form) => void; trainers: any[] }) {
  return (
    <>
      <Field label="Class name"><Input required minLength={2} placeholder="e.g. Evening spinning" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
      <Field label="Coach">
        <Select value={form.trainerId} onChange={(e) => setForm({ ...form, trainerId: e.target.value })}>
          <option value="">No coach assigned</option>
          {trainers.map((t) => <option key={t.userId} value={t.userId}>{t.user.name}</option>)}
        </Select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Day">
          <Select value={form.weekday} onChange={(e) => setForm({ ...form, weekday: e.target.value })}>
            {WEEKDAYS_EN.map((d, i) => <option key={d} value={i}>{d}</option>)}
          </Select>
        </Field>
        <Field label="Starts"><Input type="time" required value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} /></Field>
        <Field label="Ends"><Input type="time" required value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} /></Field>
      </div>
      <Field label="Capacity" hint="When it's full, members join the waitlist.">
        <Input type="number" min={1} step={1} inputMode="numeric" required value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
      </Field>
      <Field label="Description"><Textarea placeholder="What members should expect…" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
      <Checkbox label="Open for booking" checked={form.isActive} onChange={(v) => setForm({ ...form, isActive: v })} />
    </>
  );
}

function payload(form: Form) {
  const capacity = Number(form.capacity);
  if (!Number.isInteger(capacity) || capacity < 1) throw new Error('Capacity must be at least 1.');
  if (form.endTime <= form.startTime) throw new Error('The class must end after it starts.');
  return {
    name: form.name.trim(),
    ...(form.trainerId ? { trainerId: form.trainerId } : {}),
    weekday: Number(form.weekday), startTime: form.startTime, endTime: form.endTime,
    capacity, description: form.description.trim(), isActive: form.isActive,
  };
}

export default function AdminClassesPage() {
  const { locale } = useLocale();
  const trainers = useApi<{ data: any[] }>('/api/v1/admin/trainers');
  const [refresh, setRefresh] = useState(0);
  const [notice, setNotice] = useState('');
  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState<Form>(empty);
  const [editing, setEditing] = useState<any | null>(null);
  const [editForm, setEditForm] = useState<Form>(empty);
  const [deleting, setDeleting] = useState<any | null>(null);
  const trainerOptions = trainers.data?.data ?? [];

  function done(msg: string) { setNotice(msg); setRefresh((v) => v + 1); }

  return (
    <div>
      <Notice>{notice}</Notice>
      <ListPage<any>
        key={refresh}
        title="Group classes"
        description="The weekly class schedule members book from their accounts."
        endpoint="/api/v1/admin/classes?pageSize=50"
        emptyText="No classes yet. Add the first one to the schedule."
        actions={<Button onClick={() => { setCreateForm(empty); setCreating(true); }}>Add class</Button>}
        columns={[
          { label: 'Class', render: (r) => r.name },
          { label: 'Coach', render: (r) => classTrainerName(r) || '—' },
          { label: 'When', render: (r) => classWhen(r, locale) },
          { label: 'Booked', render: (r) => `${r.bookedCount ?? r.enrolledCount ?? 0} / ${r.capacity ?? '—'}` },
          { label: 'Status', render: (r) => <StatusBadge status={r.isActive === false ? 'INACTIVE' : 'ACTIVE'} /> },
          { label: 'Actions', render: (r) => (
            <RowActions>
              <SmallButton onClick={() => {
                setEditForm({
                  name: r.name ?? '', trainerId: r.trainerId ?? r.trainer?.userId ?? '',
                  weekday: String(r.weekday ?? r.dayOfWeek ?? 6),
                  startTime: String(r.startTime ?? '18:00').slice(0, 5), endTime: String(r.endTime ?? '19:00').slice(0, 5),
                  capacity: String(r.capacity ?? 20), description: r.description ?? '', isActive: r.isActive !== false,
                });
                setEditing(r);
              }}>Edit</SmallButton>
              <SmallButton variant="destructive" onClick={() => setDeleting(r)}>Delete</SmallButton>
            </RowActions>
          ) },
        ]}
      />
      <FormDialog open={creating} title="Add class" submitLabel="Add class" onClose={() => setCreating(false)}
        onSubmit={async () => { await api('/api/v1/admin/classes', { method: 'POST', body: JSON.stringify(payload(createForm)) }); done(`${createForm.name.trim()} is on the schedule.`); }}>
        <ClassFields form={createForm} setForm={setCreateForm} trainers={trainerOptions} />
      </FormDialog>
      <FormDialog open={editing !== null} title="Edit class" submitLabel="Save changes" onClose={() => setEditing(null)}
        onSubmit={async () => { await api(`/api/v1/admin/classes/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload(editForm)) }); done(`${editForm.name.trim()} updated.`); }}>
        <ClassFields form={editForm} setForm={setEditForm} trainers={trainerOptions} />
      </FormDialog>
      <FormDialog open={deleting !== null} title="Delete this class?" destructive submitLabel="Delete class" pendingLabel="Deleting…"
        description={deleting ? `${deleting.name} will come off the schedule and members won't be able to book it.` : undefined}
        onClose={() => setDeleting(null)}
        onSubmit={async () => { await api(`/api/v1/admin/classes/${deleting.id}`, { method: 'DELETE' }); done(`${deleting.name} deleted.`); }}>
        <p className="text-sm text-muted">Past attendance for this class stays in the history.</p>
      </FormDialog>
    </div>
  );
}
