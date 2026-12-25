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
import { useLocale } from '@/lib/i18n';
import { dataName, type Translate } from '@/components/display';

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
  const { t } = useLocale();
  return (
    <>
      <Field label={t('app.plan_name_a5a4f8')}>
        <Input
          required
          minLength={2}
          placeholder={t('app.e_g_monthly_fff77a')}
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('app.price_egp_e8ce25')}>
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
        <Field label={t('app.duration_days_63b300')} hint={t('app.n_30_for_a_month_90_a9ad3f')}>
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
      <Field label={t('app.description_b5a7ad')} hint={t('app.shown_on_the_public_plans_be8095')}>
        <Textarea
          placeholder={t('app.what_s_included_gym_floor_134c74')}
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
        />
      </Field>
      <Checkbox
        label={t('app.family_plan_f22ad6')}
        checked={form.isFamily}
        onChange={(checked) => setForm({ ...form, isFamily: checked })}
      />
      {form.isFamily && (
        <Field label={t('app.max_family_members_10bb94')} hint={t('app.how_many_people_this_one_7b3575')}>
          <Input type="number" min={2} step={1} inputMode="numeric" required
            value={form.maxFamilyMembers}
            onChange={(e) => setForm({ ...form, maxFamilyMembers: e.target.value })} />
        </Field>
      )}
      <Checkbox
        label={t('app.available_for_new_memberships_0be4f6')}
        checked={form.isActive}
        onChange={(checked) => setForm({ ...form, isActive: checked })}
      />
    </>
  );
}

function planPayload(form: PlanForm, t: Translate) {
  const price = Number(form.price);
  if (form.price.trim() === '' || !Number.isFinite(price) || price <= 0) {
    throw new Error(t('app.enter_a_price_above_zero_120e1c'));
  }
  const durationDays = Number(form.durationDays);
  if (!Number.isInteger(durationDays) || durationDays < 1) {
    throw new Error(t('app.duration_must_be_a_whole_8412a0'));
  }
  const maxFamilyMembers = Number(form.maxFamilyMembers);
  if (form.isFamily && (!Number.isInteger(maxFamilyMembers) || maxFamilyMembers < 2)) {
    throw new Error(t('app.a_family_plan_must_cover_4232c9'));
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
  const { t } = useLocale();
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
        title={t('app.membership_plans_608250')}
        description={t('app.the_plans_members_can_buy_9a05b8')}
        endpoint="/api/v1/admin/membership-plans"
        actions={
          <Button
            onClick={() => {
              setCreateForm(emptyForm);
              setCreating(true);
            }}
          >
            {t('app.add_plan_17c16c')}</Button>
        }
        columns={[
          { label: t('app.name_49ee30'), render: (r) => dataName(t, r.name) },
          { label: t('app.price_360114'), render: (r) => <bdi dir="ltr">{formatMoney(r.price)}</bdi> },
          { label: t('app.duration_e02d2a'), render: (r) => t('app.days_9e4ae1', { v0: r.durationDays }) },
          { label: t('app.type_a1fa27'), render: (r) => (r.isFamily ? t('app.family_up_to_54578e', { v0: r.maxFamilyMembers ?? '—' }) : t('app.individual_2dd447')) },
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
        title={t('app.add_membership_plan_5daa2f')}
        description={t('app.it_shows_up_on_the_51e709')}
        submitLabel={t('app.add_plan_17c16c')}
        onClose={() => setCreating(false)}
        onSubmit={async () => {
          await api('/api/v1/admin/membership-plans', {
            method: 'POST',
            body: JSON.stringify(planPayload(createForm, t)),
          });
          done(t('app.the_plan_was_added_0b030f', { v0: dataName(t, createForm.name.trim()) }));
        }}
      >
        <PlanFields form={createForm} setForm={setCreateForm} />
      </FormDialog>

      <FormDialog
        open={editing !== null}
        title={t('app.edit_membership_plan_1aad10')}
        description={t('app.price_and_duration_changes_apply_d57138')}
        submitLabel={t('app.save_changes_daa6b4')}
        onClose={() => setEditing(null)}
        onSubmit={async () => {
          if (!editing) return;
          await api(`/api/v1/admin/membership-plans/${editing.id}`, {
            method: 'PATCH',
            body: JSON.stringify(planPayload(editForm, t)),
          });
          done(t('app.the_plan_was_updated_e9cfdf', { v0: dataName(t, editForm.name.trim()) }));
        }}
      >
        <PlanFields form={editForm} setForm={setEditForm} />
      </FormDialog>

      <FormDialog
        open={toggling !== null}
        title={toggling?.isActive ? t('app.deactivate_plan_64fd6a') : t('app.activate_plan_d31790')}
        description={
          toggling
            ? toggling.isActive
              ? t('app.new_members_won_t_be_2516fc', { v0: dataName(t, toggling.name) })
              : t('app.the_plan_becomes_available_again_f6e928', { v0: dataName(t, toggling.name) })
            : undefined
        }
        submitLabel={toggling?.isActive ? t('app.deactivate_plan_64fd6a') : t('app.activate_plan_d31790')}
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
              ? t('app.the_plan_is_deactivated_fdb780', { v0: dataName(t, toggling.name) })
              : t('app.the_plan_is_active_again_40a93a', { v0: dataName(t, toggling.name) }),
          );
        }}
      >
        <p className="text-sm text-muted">
          {t('app.plans_are_never_deleted_so_6ee730')}</p>
      </FormDialog>
    </>
  );
}
