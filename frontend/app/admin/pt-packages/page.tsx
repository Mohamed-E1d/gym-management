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
import { useLocale } from '@/lib/i18n';
import { dataName, type Translate } from '@/components/display';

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
  const { t } = useLocale();
  return (
    <>
      <Field label={t('app.package_name_f23405')}>
        <Input
          required
          minLength={2}
          placeholder={t('app.e_g_8_sessions_2b5ada')}
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('app.sessions_included_fdc2af')}>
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
        <Field label={t('app.valid_for_days_cbe670')} hint={t('app.how_long_the_member_has_d5fe49')}>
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
          label={t('app.discount_9ba58a')}
          hint={t('app.taken_off_the_trainer_s_d08b47')}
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
        <Field label={t('app.session_length_minutes_4a21c4')}>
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
        label={t('app.available_for_new_enrollments_6c63e9')}
        checked={form.isActive}
        onChange={(checked) => setForm({ ...form, isActive: checked })}
      />
    </>
  );
}

function wholeNumber(value: string, label: string, t: Translate) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(t('app.must_be_a_whole_number_d32d07', { v0: label }));
  }
  return parsed;
}

function packagePayload(form: PackageForm, t: Translate) {
  const discountPercent = Number(form.discountPercent);
  if (form.discountPercent.trim() === '' || !Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 90) {
    throw new Error(t('app.discount_must_be_between_0_32833b'));
  }
  return {
    name: form.name.trim(),
    sessionCount: wholeNumber(form.sessionCount, t('app.sessions_included_fdc2af'), t),
    validityDays: wholeNumber(form.validityDays, t('app.validity_b07cc2'), t),
    discountPercent,
    durationMinutes: wholeNumber(form.durationMinutes, t('app.session_length_2e40d0'), t),
    isActive: form.isActive,
  };
}

export default function Page() {
  const { t } = useLocale();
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
        title={t('app.pt_packages_f1caa1')}
        description={t('app.session_bundles_members_buy_on_4c1a6e')}
        endpoint="/api/v1/admin/pt-packages"
        actions={
          <Button
            onClick={() => {
              setCreateForm(emptyForm);
              setCreating(true);
            }}
          >
            {t('app.add_package_f75a31')}</Button>
        }
        columns={[
          { label: t('app.name_49ee30'), render: (r) => dataName(t, r.name) },
          { label: t('app.sessions_a9c4b6'), render: (r) => r.sessionCount },
          { label: t('app.validity_b07cc2'), render: (r) => t('app.days_9e4ae1', { v0: r.validityDays }) },
          { label: t('app.session_length_2e40d0'), render: (r) => t('app.min_66a1bf', { v0: r.durationMinutes }) },
          { label: t('app.discount_104d98'), render: (r) => <bdi dir="ltr">{t('app.percent', { v0: Number(r.discountPercent) })}</bdi> },
          {
            label: t('app.status_ec53a8'),
            render: (r) => <StatusBadge status={r.isActive ? 'ACTIVE' : 'INACTIVE'} />,
          },
          {
            label: t('app.actions_06df33'),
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
                  {t('app.edit_7dce12')}</SmallButton>
                <SmallButton
                  variant={r.isActive ? 'destructive' : 'outline'}
                  onClick={() => setToggling(r)}
                >
                  {r.isActive ? t('app.deactivate_109fec') : t('app.activate_a13367')}
                </SmallButton>
              </RowActions>
            ),
          },
        ]}
      />

      <FormDialog
        open={creating}
        title={t('app.add_pt_package_3f3479')}
        description={t('app.members_pick_a_trainer_first_6ab8f6')}
        submitLabel={t('app.add_package_f75a31')}
        onClose={() => setCreating(false)}
        onSubmit={async () => {
          await api('/api/v1/admin/pt-packages', {
            method: 'POST',
            body: JSON.stringify(packagePayload(createForm, t)),
          });
          done(t('app.the_package_was_added_f9f4af', { v0: dataName(t, createForm.name.trim()) }));
        }}
      >
        <PackageFields form={createForm} setForm={setCreateForm} />
      </FormDialog>

      <FormDialog
        open={editing !== null}
        title={t('app.edit_pt_package_513074')}
        description={t('app.changes_apply_to_new_enrollments_b1099e')}
        submitLabel={t('app.save_changes_daa6b4')}
        onClose={() => setEditing(null)}
        onSubmit={async () => {
          if (!editing) return;
          await api(`/api/v1/admin/pt-packages/${editing.id}`, {
            method: 'PATCH',
            body: JSON.stringify(packagePayload(editForm, t)),
          });
          done(t('app.the_package_was_updated_6c5050', { v0: dataName(t, editForm.name.trim()) }));
        }}
      >
        <PackageFields form={editForm} setForm={setEditForm} />
      </FormDialog>

      <FormDialog
        open={toggling !== null}
        title={toggling?.isActive ? t('app.deactivate_package_0a3062') : t('app.activate_package_202fe4')}
        description={
          toggling
            ? toggling.isActive
              ? t('app.members_won_t_be_able_04a544', { v0: dataName(t, toggling.name) })
              : t('app.the_package_becomes_available_again_b388f0', { v0: dataName(t, toggling.name) })
            : undefined
        }
        submitLabel={toggling?.isActive ? t('app.deactivate_package_0a3062') : t('app.activate_package_202fe4')}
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
              ? t('app.the_package_is_deactivated_31ddc7', { v0: dataName(t, toggling.name) })
              : t('app.the_package_is_active_again_17d7b6', { v0: dataName(t, toggling.name) }),
          );
        }}
      >
        <p className="text-sm text-muted">
          {t('app.packages_are_never_deleted_so_b16858')}</p>
      </FormDialog>
    </>
  );
}
