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
import { formatMoney, WEEKDAYS_AR, WEEKDAYS_EN } from '@/lib/format';
import { useLocale } from '@/lib/i18n';
import { dataName, type Translate, errorText } from '@/components/display';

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

function parseNumber(value: string, label: string, { min, max, whole = false }: { min: number; max?: number; whole?: boolean }, t: Translate) {
  const parsed = Number(value);
  if (value.trim() === '' || !Number.isFinite(parsed) || parsed < min || (max !== undefined && parsed > max)) {
    throw new Error(
      max !== undefined
        ? t('app.must_be_between_and_90f356', { v0: label, v1: min, v2: max })
        : t('app.must_be_5ba46e', { v0: label, v1: min > 0 ? t('app.at_least_535508', { v0: min }) : t('app.or_more_d1b162', { v0: min }) }),
    );
  }
  return whole ? Math.trunc(parsed) : parsed;
}

function profilePayload(form: TrainerForm, t: Translate) {
  return {
    specialization: form.specialization.trim(),
    experienceYears: parseNumber(form.experienceYears, t('app.experience_4038d5'), { min: 0, whole: true }, t),
    certifications: form.certifications.trim(),
    bio: form.bio.trim(),
    sessionPrice: parseNumber(form.sessionPrice, t('app.session_price_ec9451'), { min: 0.01 }, t),
    maxActiveClients: parseNumber(form.maxActiveClients, t('app.max_active_clients_1b72ad'), { min: 1, whole: true }, t),
    commissionRate: parseNumber(form.commissionRate, t('app.commission_rate_c28c0a'), { min: 0, max: 100 }, t),
  };
}

function ProfileFields({
  form,
  setForm,
}: {
  form: TrainerForm;
  setForm: (form: TrainerForm) => void;
}) {
  const { t } = useLocale();
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('app.specialization_ab4485')}>
          <Input
            placeholder={t('app.e_g_strength_conditioning_2cd2ae')}
            value={form.specialization}
            onChange={(e) => setForm({ ...form, specialization: e.target.value })}
          />
        </Field>
        <Field label={t('app.experience_years_35bfb8')}>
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
      <Field label={t('app.certifications_13e637')}>
        <Input
          placeholder={t('app.e_g_issa_cpt_cpr_66f3f4')}
          value={form.certifications}
          onChange={(e) => setForm({ ...form, certifications: e.target.value })}
        />
      </Field>
      <Field label={t('app.bio_713a01')} hint={t('app.shown_on_the_trainer_s_f2b163')}>
        <Textarea
          placeholder={t('app.a_couple_of_lines_about_f25f09')}
          value={form.bio}
          onChange={(e) => setForm({ ...form, bio: e.target.value })}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t('app.session_price_egp_2a6e1b')}>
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
        <Field label={t('app.max_active_clients_1b72ad')}>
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
        <Field label={t('app.commission_bbd7f8')}>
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
  const { locale, t } = useLocale();
  const days = locale === 'ar' ? WEEKDAYS_AR : WEEKDAYS_EN;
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
      setPageError(err instanceof Error ? err.message : t('app.could_not_load_the_availability_602f0b'));
    } finally {
      setLoadingHoursFor('');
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
      <ListPage<Trainer>
        key={refresh}
        title={t('app.trainers_8acc95')}
        description={t('app.trainer_profiles_session_prices_and_eb67ef')}
        endpoint="/api/v1/admin/trainers"
        actions={
          <Button
            onClick={() => {
              setCreateForm(emptyForm);
              setCreating(true);
            }}
          >
            {t('app.add_trainer_908139')}</Button>
        }
        columns={[
          { label: t('app.name_49ee30'), render: (r) => r.user.name },
          { label: t('app.specialization_ab4485'), render: (r) => dataName(t, r.specialization) || '—' },
          { label: t('app.experience_4038d5'), render: (r) => t('app.yrs_55f6e6', { v0: r.experienceYears }) },
          { label: t('app.session_price_ec9451'), render: (r) => <bdi dir="ltr">{formatMoney(r.sessionPrice)}</bdi> },
          { label: t('app.capacity_3b8f76'), render: (r) => r.maxActiveClients },
          { label: t('app.commission_9180f9'), render: (r) => <bdi dir="ltr">{t('app.percent', { v0: Number(r.commissionRate) })}</bdi> },
          { label: t('app.accepting_33d5b5'), render: (r) => (r.acceptingClients ? t('app.yes_93cba0') : t('app.no_bafd73')) },
          {
            label: t('app.actions_06df33'),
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
                  {t('app.edit_7dce12')}</SmallButton>
                <SmallButton
                  disabled={loadingHoursFor === r.userId}
                  onClick={() => void openHours(r)}
                >
                  {loadingHoursFor === r.userId ? t('app.loading_5f02f0') : t('app.hours_6a7e73')}
                </SmallButton>
              </RowActions>
            ),
          },
        ]}
      />

      <FormDialog
        open={creating}
        title={t('app.add_trainer_908139')}
        description={t('app.creates_the_trainer_s_sign_9334af')}
        submitLabel={t('app.add_trainer_908139')}
        onClose={() => setCreating(false)}
        onSubmit={async () => {
          await api('/api/v1/admin/trainers', {
            method: 'POST',
            body: JSON.stringify({
              name: createForm.name.trim(),
              email: createForm.email.trim(),
              password: createForm.password,
              ...profilePayload(createForm, t),
            }),
          });
          done(t('app.was_added_set_their_weekly_f4fa8d', { v0: createForm.name.trim() }));
        }}
      >
        <Field label={t('app.full_name_f11b36')}>
          <Input
            required
            minLength={2}
            autoComplete="name"
            placeholder={t('app.e_g_karim_adel_f6ee96')}
            value={createForm.name}
            onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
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
          <Field label={t('app.password_dc647e')} hint={t('app.at_least_8_characters_e6dd27')}>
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
        title={t('app.edit_trainer_23bdf9')}
        description={
          editing
            ? t('app.price_and_commission_changes_apply_8afdd2', { v0: editing.user.name, v1: editing.user.email })
            : undefined
        }
        submitLabel={t('app.save_changes_daa6b4')}
        onClose={() => setEditing(null)}
        onSubmit={async () => {
          if (!editing) return;
          await api(`/api/v1/admin/trainers/${editing.userId}`, {
            method: 'PATCH',
            body: JSON.stringify({
              ...profilePayload(editForm, t),
              acceptingClients: editForm.acceptingClients,
            }),
          });
          done(t('app.s_profile_was_updated_bbea52', { v0: editing.user.name }));
        }}
      >
        <ProfileFields form={editForm} setForm={setEditForm} />
        <Checkbox
          label={t('app.accepting_new_clients_8959b7')}
          checked={editForm.acceptingClients}
          onChange={(checked) => setEditForm({ ...editForm, acceptingClients: checked })}
        />
      </FormDialog>

      <FormDialog
        open={hoursFor !== null}
        title={t('app.weekly_hours_18ef18')}
        description={
          hoursFor
            ? t('app.when_members_can_book_pt_785675', { v0: hoursFor.user.name })
            : undefined
        }
        submitLabel={t('app.save_hours_7a7218')}
        onClose={() => setHoursFor(null)}
        onSubmit={async () => {
          if (!hoursFor) return;
          for (const window of windows) {
            if (!window.startTime || !window.endTime) {
              throw new Error(t('app.fill_in_both_a_start_e2f62e'));
            }
            if (window.endTime <= window.startTime) {
              throw new Error(t('app.on_the_end_time_has_645fb7', { v0: days[window.weekday] }));
            }
          }
          await api(`/api/v1/admin/trainers/${hoursFor.userId}/availability`, {
            method: 'PUT',
            body: JSON.stringify({ windows }),
          });
          done(t('app.weekly_hours_saved_for_0fd899', { v0: hoursFor.user.name }));
        }}
      >
        {windows.length === 0 && (
          <p className="text-sm text-muted">
            {t('app.no_hours_set_yet_so_707bd2')}</p>
        )}
        {windows.map((window, index) => (
          <div
            key={index}
            className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1fr_auto_auto_auto]"
          >
            <Field label={index === 0 ? t('app.day_03727a') : ' '}>
              <Select
                aria-label={t('app.day_03727a')}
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
            <Field label={index === 0 ? t('app.from_5da618') : ' '}>
              <Input
                type="time"
                aria-label={t('app.start_time_e5b59b', { v0: days[window.weekday] })}
                value={window.startTime}
                onChange={(e) =>
                  setWindows(
                    windows.map((w, i) => (i === index ? { ...w, startTime: e.target.value } : w)),
                  )
                }
              />
            </Field>
            <Field label={index === 0 ? t('app.to_e12167') : ' '}>
              <Input
                type="time"
                aria-label={t('app.end_time_3213e1', { v0: days[window.weekday] })}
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
              {t('app.remove_1063e3')}</SmallButton>
          </div>
        ))}
        <div>
          <SmallButton
            onClick={() =>
              setWindows([...windows, { weekday: 6, startTime: '10:00', endTime: '22:00' }])
            }
          >
            {t('app.add_hours_94656a')}</SmallButton>
          <p className="mt-2 text-xs text-muted">
            {t('app.split_shifts_are_fine_add_569226')}</p>
        </div>
      </FormDialog>
    </>
  );
}
