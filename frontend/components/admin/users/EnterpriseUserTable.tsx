'use client';
import { useSiteSettings } from '@/lib/site-settings-context';
import Link from 'next/link';
import { Pencil, UserCheck, UserX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ActiveBadge } from '@/components/admin/shared/EnterpriseUI';
import { resolveMultiLang } from '@/components/admin/shared/MultiLangInput';
import { useLocale } from '@/lib/i18n/use-locale';
import { userName } from '@/lib/admin-enterprise';
import { cn } from '@/lib/utils';
import type { EnterpriseUser } from '@/types/admin-org-rbac';

export function EnterpriseUserTable({
  users,
  onStatus,
}: {
  users: EnterpriseUser[];
  onStatus: (user: EnterpriseUser) => void;
}) {
  const { t, locale } = useLocale();
  const { settings } = useSiteSettings();
  const c = t.common.admin,
    d = t.users;
  return (
    <div className='overflow-hidden rounded-xl border bg-card'>
      <Table>
        <TableHeader className='bg-muted/40'>
          <TableRow>
            {[d.employeeCode, d.name, d.orgUnit, d.roles, ...(settings.mbtiEnabled ? [d.mbtiType] : []), c.status].map(
              label => (
                <TableHead key={label}>{label}</TableHead>
              ),
            )}
            <TableHead className='text-right'>{c.actions}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {users.map(user => (
            <TableRow key={user.id}>
              <TableCell className='font-mono text-xs'>{user.employeeCode || c.none}</TableCell>
              <TableCell>
                <p className='font-medium'>{userName(user)}</p>
                <p className='text-xs text-muted-foreground'>{user.username}</p>
                <p className='max-w-60 truncate text-xs text-muted-foreground' title={user.email}>
                  {user.email}
                </p>
              </TableCell>
              <TableCell>
                {user.orgUnit ? resolveMultiLang(user.orgUnit.nameI18n, locale) : c.none}
              </TableCell>
              <TableCell>
                <div className='flex max-w-56 flex-wrap gap-1'>
                  {user.roles.map(role => (
                    <Badge
                      key={role.id}
                      variant={role.isSystemAdmin ? 'outline' : 'info'}
                      className={
                        role.isSystemAdmin
                          ? 'border-accent-foreground/30 bg-accent text-accent-foreground'
                          : undefined
                      }
                    >
                      {resolveMultiLang(role.nameI18n, locale)}
                    </Badge>
                  ))}
                </div>
              </TableCell>
              {settings.mbtiEnabled ? (
              <TableCell>
                <Badge variant='secondary'>{user.mbtiType || d.untested}</Badge>
              </TableCell>
              ) : null}
              <TableCell>
                <ActiveBadge active={user.active} />
              </TableCell>
              <TableCell className='w-px whitespace-nowrap text-right'>
                <div className='inline-flex items-center justify-end gap-1.5'>
                  <Button
                    variant='outline'
                    size='sm'
                    className='h-8 gap-1.5 px-2.5 text-xs'
                    asChild
                  >
                    <Link href={`/admin/users/${user.id}`}>
                      <Pencil
                        aria-hidden='true'
                        className='size-3.5 text-muted-foreground'
                      />
                      <span>{c.edit}</span>
                    </Link>
                  </Button>
                  <Button
                    type='button'
                    variant='ghost'
                    size='sm'
                    className={cn(
                      'h-8 gap-1.5 px-2.5 text-xs',
                      user.active
                        ? 'text-muted-foreground hover:bg-destructive-soft hover:text-destructive'
                        : 'text-foreground hover:bg-success-soft hover:text-success',
                    )}
                    onClick={() => onStatus(user)}
                  >
                    {user.active ? (
                      <UserX aria-hidden='true' className='size-3.5' />
                    ) : (
                      <UserCheck aria-hidden='true' className='size-3.5' />
                    )}
                    <span>{user.active ? d.suspend : d.activate}</span>
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
