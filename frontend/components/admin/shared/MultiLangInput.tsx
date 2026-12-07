'use client';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Locale } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export interface MultiLangValue {
  vi?: string;
  'zh-TW'?: string;
  en?: string;
}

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
  const currentValue = value.vi ?? resolveMultiLang(value, 'vi');

  return (
    <div className={cn('space-y-2', className)}>
      <Label htmlFor={id}>
        {required ? <span className='mr-1 text-destructive'>*</span> : null}
        {label}
      </Label>

      <Input
        id={id}
        value={currentValue}
        onChange={e => onChange({ ...value, vi: e.target.value })}
        placeholder={placeholder}
        aria-invalid={error ? true : undefined}
      />

      {hint ? <p className='text-xs text-muted-foreground'>{hint}</p> : null}

      {error ? <p className='text-xs text-destructive'>{error}</p> : null}
    </div>
  );
}
