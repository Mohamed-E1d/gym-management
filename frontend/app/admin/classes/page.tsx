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
import { WEEKDAYS_AR, WEEKDAYS_EN } from '@/lib/format';
import { useLocale } from '@/lib/i18n';
import { dataName, type Translate } from '@/components/display';

const empty = { name: '', trainerId: '', weekday: '6', startTime: '18:00', endTime: '19:00', capacity: '20', description: '', isActive: true };
type Form = typeof empty;

function ClassFields({ form, setForm, trainers }: { form: Form; setForm: (f: Form) => void; trainers: any[] }) {
  const { locale, t } = useLocale();
  return (
    <>
      <Field label={t('app.class_name_913bbb')}><Input required minLength={2} placeholder={t('app.e_g_evening_spinning_2f5fc4')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
      <Field label={t('app.coach_a8cbab')}>
        <Select value={form.trainerId} onChange={(e) => setForm({ ...form, trainerId: e.target.value })}>
          <option value="">{t('app.no_coach_assigned_e1ca03')}</option>
          {trainers.map((trainer) => <option key={trainer.userId} value={trainer.userId}>{trainer.user.name}</option>)}
        </Select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t('app.day_03727a')}>
          <Select value={form.weekday} onChange={(e) => setForm({ ...form, weekday: e.target.value })}>
            {(locale === 'ar' ? WEEKDAYS_AR : WEEKDAYS_EN).map((d, i) => <option key={d} value={i}>{d}</option>)}
          </Select>
        </Field>
        <Field label={t('app.starts_161f25')}><Input type="time" required value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} /></Field>
        <Field label={t('app.ends_da22a1')}><Input type="time" required value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} /></Field>
      </div>
      <Field label={t('app.capacity_3b8f76')} hint={t('app.when_it_s_full_members_6f87f1')}>
        <Input type="number" min={1} step={1} inputMode="numeric" required value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
      </Field>
      <Field label={t('app.description_b5a7ad')}><Textarea placeholder={t('app.what_members_should_expect_55e592')} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
      <Checkbox label={t('app.open_for_booking_93e3ac')} checked={form.isActive} onChange={(v) => setForm({ ...form, isActive: v })} />
    </>
  );
}

function payload(form: Form, t: Translate) {
  const capacity = Number(form.capacity);
  if (!Number.isInteger(capacity) || capacity < 1) throw new Error(t('app.capacity_must_be_at_least_6f6e8b'));
  if (form.endTime <= form.startTime) throw new Error(t('app.the_class_must_end_after_644f06'));
  return {
    name: form.name.trim(),
    ...(form.trainerId ? { trainerId: form.trainerId } : {}),
    weekday: Number(form.weekday), startTime: form.startTime, endTime: form.endTime,
    capacity, description: form.description.trim(), isActive: form.isActive,
  };
}

export default function AdminClassesPage() {
  const { locale, t } = useLocale();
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
        title={t('app.group_classes_10b892')}
        description={t('app.the_weekly_class_schedule_members_05457a')}
        endpoint="/api/v1/admin/classes?pageSize=50"
        emptyText={t('app.no_classes_yet_add_the_ae9c38')}
        actions={<Button onClick={() => { setCreateForm(empty); setCreating(true); }}>{t('app.add_class_e2d49c')}</Button>}
        columns={[
          { label: t('app.class_9bd813'), render: (r) => dataName(t, r.name) },
          { label: t('app.coach_a8cbab'), render: (r) => classTrainerName(r) || '—' },
          { label: t('app.when_4e97ae'), render: (r) => classWhen(r, locale) },
          { label: t('app.booked_055ef0'), render: (r) => `${r.bookedCount ?? r.enrolledCount ?? 0} / ${r.capacity ?? '—'}` },
          { label: t('app.status_ec53a8'), render: (r) => <StatusBadge status={r.isActive === false ? 'INACTIVE' : 'ACTIVE'} /> },
          { label: t('app.actions_06df33'), render: (r) => (
            <RowActions>
              <SmallButton onClick={() => {
                setEditForm({
                  name: r.name ?? '', trainerId: r.trainerId ?? r.trainer?.userId ?? '',
                  weekday: String(r.weekday ?? r.dayOfWeek ?? 6),
                  startTime: String(r.startTime ?? '18:00').slice(0, 5), endTime: String(r.endTime ?? '19:00').slice(0, 5),
                  capacity: String(r.capacity ?? 20), description: r.description ?? '', isActive: r.isActive !== false,
                });
                setEditing(r);
              }}>{t('app.edit_7dce12')}</SmallButton>
              <SmallButton variant="destructive" onClick={() => setDeleting(r)}>{t('app.delete_f2a6c4')}</SmallButton>
            </RowActions>
          ) },
        ]}
      />
      <FormDialog open={creating} title={t('app.add_class_e2d49c')} submitLabel={t('app.add_class_e2d49c')} onClose={() => setCreating(false)}
        onSubmit={async () => { await api('/api/v1/admin/classes', { method: 'POST', body: JSON.stringify(payload(createForm, t)) }); done(t('app.is_on_the_schedule_0eb5a2', { v0: dataName(t, createForm.name.trim()) })); }}>
        <ClassFields form={createForm} setForm={setCreateForm} trainers={trainerOptions} />
      </FormDialog>
      <FormDialog open={editing !== null} title={t('app.edit_class_d16db8')} submitLabel={t('app.save_changes_daa6b4')} onClose={() => setEditing(null)}
        onSubmit={async () => { await api(`/api/v1/admin/classes/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload(editForm, t)) }); done(t('app.updated_ab6aeb', { v0: dataName(t, editForm.name.trim()) })); }}>
        <ClassFields form={editForm} setForm={setEditForm} trainers={trainerOptions} />
      </FormDialog>
      <FormDialog open={deleting !== null} title={t('app.delete_this_class_81b401')} destructive submitLabel={t('app.delete_class_d5b143')} pendingLabel={t('app.deleting_834915')}
        description={deleting ? t('app.will_come_off_the_schedule_9b0692', { v0: dataName(t, deleting.name) }) : undefined}
        onClose={() => setDeleting(null)}
        onSubmit={async () => { await api(`/api/v1/admin/classes/${deleting.id}`, { method: 'DELETE' }); done(t('app.deleted_55e075', { v0: dataName(t, deleting.name) })); }}>
        <p className="text-sm text-muted">{t('app.past_attendance_for_this_class_ef29eb')}</p>
      </FormDialog>
    </div>
  );
}
