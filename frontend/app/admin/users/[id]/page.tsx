'use client';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { AdminPageHeader } from '@/components/admin/admin-ui';
import { UserProfileEditor } from '@/components/admin/users/UserProfileEditor';
import { EnterpriseState } from '@/components/admin/shared/EnterpriseUI';
import { useAdminResource } from '@/hooks/useAdminResource';
import { flattenUnits, userName } from '@/lib/admin-enterprise';
import { useLocale } from '@/lib/i18n/use-locale';
import type { EnterpriseUser, OrgUnitsResponse, RolesResponse } from '@/types/admin-org-rbac';

export default function UserProfilePage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useLocale();
  const user = useAdminResource<EnterpriseUser>(`/admin/users/${encodeURIComponent(id)}`, { keepPreviousData: true });
  const units = useAdminResource<OrgUnitsResponse>('/admin/org-units?pageSize=100');
  const roles = useAdminResource<RolesResponse>('/admin/roles');
  const reload = () => {
    user.reload();
    units.reload();
    roles.reload();
  };
  return (
    <div className='space-y-5'>
      <Link className='text-sm text-primary hover:underline' href='/admin/users'>
        {t.common.admin.back}
      </Link>
      <AdminPageHeader
        title={user.data ? userName(user.data) : t.users.basic}
        description={t.users.description}
      />
      <EnterpriseState
        skeletonVariant="form"
        loading={user.loading || units.loading || roles.loading}
        isRefreshing={user.isRefreshing && !units.loading && !roles.loading}
        error={user.error || units.error || roles.error}
        retry={reload}
      >
        {user.data ? (
          <UserProfileEditor
            key={`${user.data.id}-${user.data.updatedAt}`}
            user={user.data}
            units={flattenUnits(units.data?.tree ?? [])}
            roles={roles.data?.items ?? []}
            onSaved={user.reload}
          />
        ) : null}
      </EnterpriseState>
    </div>
  );
}
