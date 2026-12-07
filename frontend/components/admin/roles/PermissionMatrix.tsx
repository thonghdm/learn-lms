'use client';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useLocale } from '@/lib/i18n/use-locale';
import {
  RBAC_ACTIONS,
  type ModuleMatrix,
  type PermissionMatrix as Matrix,
  type RbacAction,
  type RbacModule,
} from '@/types/admin-org-rbac';

export function PermissionMatrix({
  modules,
  value,
  onChange,
  locked,
}: {
  modules: ModuleMatrix;
  value: Matrix;
  onChange: (value: Matrix) => void;
  locked: boolean;
}) {
  const { t } = useLocale();
  const d = t.roles;
  const keys = Object.keys(modules) as RbacModule[];
  const state = (cells: boolean[]) =>
    cells.every(Boolean) ? true : cells.some(Boolean) ? ('indeterminate' as const) : false;
  const toggleColumn = (action: RbacAction, checked: boolean) => {
    const next = { ...value };
    keys
      .filter(module => modules[module].includes(action))
      .forEach(module => {
        next[module] = { ...next[module], [action]: checked };
      });
    onChange(next);
  };
  return (
    <div className='overflow-hidden rounded-xl border bg-card'>
      <Table>
        <TableHeader className='bg-muted/40'>
          <TableRow>
            <TableHead className='min-w-48'>{d.module}</TableHead>
            {RBAC_ACTIONS.map(action => (
              <TableHead key={action}>
                <label className='flex items-center gap-2'>
                  <Checkbox
                    disabled={locked}
                    aria-label={`${d.selectAll}: ${d[action]}`}
                    checked={state(
                      keys
                        .filter(module => modules[module].includes(action))
                        .map(module => value[module]?.[action] === true),
                    )}
                    onCheckedChange={checked => toggleColumn(action, checked === true)}
                  />
                  {d[action]}
                </label>
              </TableHead>
            ))}
            <TableHead>{d.selectAll}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {keys.map(module => (
            <TableRow key={module}>
              <TableCell className='font-medium'>{d.modules[module]}</TableCell>
              {RBAC_ACTIONS.map(action => (
                <TableCell key={action}>
                  <Checkbox
                    disabled={locked || !modules[module].includes(action)}
                    checked={value[module]?.[action] === true}
                    aria-label={`${d.modules[module]}: ${d[action]}${!modules[module].includes(action) ? ` (${d.unsupported})` : ''}`}
                    onCheckedChange={checked =>
                      onChange({
                        ...value,
                        [module]: { ...value[module], [action]: checked === true },
                      })
                    }
                  />
                </TableCell>
              ))}
              <TableCell>
                <Checkbox
                  disabled={locked}
                  aria-label={`${d.selectAll}: ${d.modules[module]}`}
                  checked={state(modules[module].map(action => value[module]?.[action] === true))}
                  onCheckedChange={checked =>
                    onChange({
                      ...value,
                      [module]: Object.fromEntries(
                        modules[module].map(action => [action, checked === true]),
                      ),
                    })
                  }
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
