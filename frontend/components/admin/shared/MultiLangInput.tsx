'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Locale } from '@/lib/i18n';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/utils';

export interface MultiLangValue {
  vi?: string;
  'zh-TW'?: string;
  en?: string;
}

const LANG_KEYS: (keyof MultiLangValue)[] = ['vi', 'zh-TW', 'en'];

export function resolveMultiLang(
  value: MultiLangValue | string | null | undefined,
  locale: Locale,
): string {
  if (!value) return '';
  if (typeof value === 'string') return value;
  return (
    value[locale]?.trim() ||
    value.vi?.trim() ||
    value['zh-TW']?.trim() ||
    value.en?.trim() ||
    ''
  );
}

export function MultiLangInput({
  id,
  label,
  value,
  onChange,
  locale: localeProp,
  placeholder,
  required,
  error,
  hint,
  className,
}: {
  id: string;
  label: string;
  value: MultiLangValue;
  onChange: (next: MultiLangValue) => void;
  locale?: Locale;
  placeholder?: string;
  required?: boolean;
  error?: string;
  hint?: string;
  className?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const { locale: activeLocale, t } = useLocale();
  const primaryKey: keyof MultiLangValue = localeProp ?? activeLocale;
  const secondaryKeys = LANG_KEYS.filter(key => key !== primaryKey);
  const filledCount = LANG_KEYS.filter(key => Boolean(value[key]?.trim())).length;
  const labels = t.common.multiLang;

  const updateField = (key: keyof MultiLangValue, text: string) => {
    onChange({ ...value, [key]: text });
  };

  return (
    <div className={cn('space-y-2', className)}>
      <Label htmlFor={id}>
        {required ? <span className='mr-1 text-destructive'>*</span> : null}
        {label}
      </Label>

      <div className='flex items-center gap-3'>
        <span className='w-28 shrink-0 text-xs font-medium text-muted-foreground'>
          {labels[primaryKey]}
        </span>
        <Input
          id={id}
          value={value[primaryKey] ?? ''}
          onChange={e => updateField(primaryKey, e.target.value)}
          placeholder={placeholder}
          aria-invalid={error ? true : undefined}
        />
      </div>

      <div className='flex items-center justify-between pt-0.5'>
        <button
          type='button'
          onClick={() => setExpanded(prev => !prev)}
          className='inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground'
        >
          {expanded ? (
            <ChevronDown aria-hidden='true' className='size-3.5' />
          ) : (
            <ChevronRight aria-hidden='true' className='size-3.5' />
          )}
          {labels.otherLanguages}
        </button>
        <span className='rounded bg-muted px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground'>
          {labels.filledCount(filledCount, LANG_KEYS.length)}
        </span>
      </div>

      {expanded ? (
        <div className='space-y-2 rounded-lg border bg-muted/30 p-3'>
          {secondaryKeys.map(key => (
            <div key={key} className='flex items-center gap-3'>
              <Label
                htmlFor={`${id}-${key}`}
                className='w-28 shrink-0 text-xs font-normal text-muted-foreground'
              >
                {labels[key]}
              </Label>
              <Input
                id={`${id}-${key}`}
                value={value[key] ?? ''}
                onChange={e => updateField(key, e.target.value)}
                placeholder={placeholder}
              />
            </div>
          ))}
        </div>
      ) : null}

      <p className='text-xs text-muted-foreground'>{hint || labels.defaultHint}</p>

      {error ? <p className='text-xs text-destructive'>{error}</p> : null}
    </div>
  );
}
