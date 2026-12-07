'use client';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { EnterpriseSelect, TextField, ToggleField } from '@/components/admin/shared/EnterpriseUI';
import { resolveMultiLang } from '@/components/admin/shared/MultiLangInput';
import { useLocale } from '@/lib/i18n/use-locale';
import { MBTI_TYPES, type EnterpriseRole, type OrgUnit } from '@/types/admin-org-rbac';
import type { UserDraft } from './user-form';

export function UserBasicFields({
  value,
  onChange,
  units,
  roles,
}: {
  value: UserDraft;
  onChange: (draft: UserDraft) => void;
  units: OrgUnit[];
  roles: EnterpriseRole[];
}) {
  const { locale, t } = useLocale();
  const d = t.users,
    c = t.common.admin;
  const change = <K extends keyof UserDraft>(key: K, next: UserDraft[K]) =>
    onChange({ ...value, [key]: next });
  return (
    <div className='space-y-5'>
      <div className='grid gap-4 sm:grid-cols-2'>
        {(['firstName', 'lastName', 'employeeCode', 'jobTitle', 'phone', 'email'] as const).map(
          key => (
            <TextField
              key={key}
              id={`user-${key}`}
              label={d[key]}
              type={key === 'email' ? 'email' : key === 'phone' ? 'tel' : 'text'}
              value={value[key]}
              onChange={e => change(key, e.target.value)}
            />
          ),
        )}
        <EnterpriseSelect
          label={d.orgUnit}
          value={value.orgUnitId}
          onValueChange={next => change('orgUnitId', next)}
          options={[
            { value: '', label: c.none },
            ...units.map(unit => ({
              value: unit.id,
              label: resolveMultiLang(unit.nameI18n, locale),
            })),
          ]}
        />
        {(['hireDate', 'birthDate', 'leaveDate'] as const).map(key => (
          <TextField
            key={key}
            id={`user-${key}`}
            label={d[key]}
            type='date'
            value={value[key]}
            onChange={e => change(key, e.target.value)}
          />
        ))}
        <EnterpriseSelect
          label={d.contentLanguage}
          value={value.contentLanguage}
          onValueChange={next => change('contentLanguage', next as UserDraft['contentLanguage'])}
          options={[
            { value: 'ALL', label: d.allLanguages },
            ...(['vi', 'zh-TW', 'en'] as const).map(key => ({
              value: key,
              label: t.common.multiLang[key],
            })),
          ]}
        />
        <EnterpriseSelect
          label={d.mbtiType}
          value={value.mbtiType}
          onValueChange={next => change('mbtiType', next)}
          options={[
            { value: '', label: d.untested },
            ...MBTI_TYPES.map(type => ({ value: type, label: type })),
          ]}
        />
      </div>
      <fieldset className='space-y-3'>
        <legend className='mb-2 text-sm font-medium'>{d.roles}</legend>
        <div className='grid gap-2 sm:grid-cols-2'>
          {roles.map(role => (
            <label key={role.id} className='flex items-center gap-3 rounded-lg border p-3 text-sm'>
              <Checkbox
                checked={value.roleIds.includes(role.id)}
                onCheckedChange={checked =>
                  change(
                    'roleIds',
                    checked
                      ? [...value.roleIds, role.id]
                      : value.roleIds.filter(id => id !== role.id),
                  )
                }
              />
              {resolveMultiLang(role.nameI18n, locale)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className='grid gap-3 sm:grid-cols-2'>
        <ToggleField
          id='user-console'
          label={d.console}
          checked={value.canAccessConsole}
          onChange={next => change('canAccessConsole', next)}
        />
        <ToggleField
          id='user-active'
          label={c.active}
          checked={value.active}
          onChange={next => change('active', next)}
        />
      </div>
      <div className='space-y-2'>
        <Label htmlFor='user-notes'>{d.notes}</Label>
        <textarea
          id='user-notes'
          value={value.notes}
          rows={3}
          maxLength={10000}
          onChange={e => change('notes', e.target.value)}
          className='w-full rounded-lg border bg-background p-3 text-sm focus-visible:outline-2 focus-visible:outline-primary'
        />
      </div>
    </div>
  );
}
