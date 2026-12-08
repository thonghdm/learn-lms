'use client';
import { useSiteSettings } from '@/lib/site-settings-context';
import Link from 'next/link';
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
            {[d.employeeCode, d.name, d.orgUnit, d.roles, ...(settings.mbtiEnabled ? [d.mbtiType] : []), c.status, c.actions].map(
              label => (
                <TableHead key={label}>{label}</TableHead>
              ),
            )}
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
                      variant='outline'
                      className={
                        role.isSystemAdmin
                          ? 'border-purple-100 bg-purple-50 text-purple-700'
                          : 'border-sky-100 bg-sky-50 text-sky-700'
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
              <TableCell>
                <div className='flex flex-col gap-1'>
                  <Button variant='outline' size='sm' asChild>
                    <Link href={`/admin/users/${user.id}`}>{c.edit}</Link>
                  </Button>
                  <Button variant='ghost' size='sm' onClick={() => onStatus(user)}>
                    {user.active ? d.suspend : d.activate}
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
