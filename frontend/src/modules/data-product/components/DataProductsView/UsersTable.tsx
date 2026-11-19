import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@tremor/react';
import { useTranslation } from 'react-i18next';
import { ShieldOff } from 'lucide-react';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { Avatar } from '@/common/components/ui/Avatar';

interface DataProductUserInstance {
  username: string;
  permissions: string[];
  user_teams: string[];
  user_organizations: string[];
}

interface UsersTableProps {
  data: DataProductUserInstance[] | undefined;
  isLoading: boolean;
}

const PERMISSION_STYLES: Record<string, { className: string }> = {
  own: {
    className: 'bg-purple-50 text-purple-700 border border-purple-200',
  },
  edit: {
    className: 'bg-blue-50 text-blue-700 border border-blue-200',
  },
  consume: {
    className: 'bg-green-50 text-green-700 border border-green-200',
  },
};

function PermissionBadge({ permission }: { permission: string }) {
  const { t } = useTranslation();
  const key = permission.toLowerCase();
  const labels: Record<string, string> = {
    own: t('productRoles.owner'),
    edit: t('productRoles.editor'),
    consume: t('productRoles.consumer'),
  };
  const cfg = PERMISSION_STYLES[key] ?? {
    className: 'bg-gray-50 text-gray-600 border border-gray-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${cfg.className}`}
    >
      {labels[key] ?? permission}
    </span>
  );
}

export default function UsersTable({ data, isLoading }: UsersTableProps) {
  const { t } = useTranslation();

  // `view` is not treated as an explicit grant here: anyone on the platform
  // is effectively a viewer of a public product, so listing them in the
  // governance table would drown the meaningful roles (Owner / Editor /
  // Consumer). Strip `view` from each user's permission list, then drop any
  // user who no longer has any explicit permission left.
  const rows = (data ?? [])
    .map((u) => ({
      ...u,
      permissions: u.permissions.filter((p) => p.toLowerCase() !== 'view'),
    }))
    .filter((u) => u.permissions.length > 0);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[200px]">
        <div className="w-7 h-7 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={ShieldOff}
        title={
          t('dataProductsGovernance.noUsersTitle') || 'No Users With Access'
        }
        description={
          t('dataProductsGovernance.noUsersDesc') ||
          'No users have been granted access to this data product yet.'
        }
      />
    );
  }

  return (
    <div className="rounded-lg border border-gray-200 overflow-hidden">
      <Table>
        <TableHead>
          <TableRow className="bg-gray-50">
            <TableHeaderCell className="text-xs font-semibold text-muted uppercase tracking-wide py-3 px-4">
              {t('dataProductsGovernance.usersNameFeature')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs font-semibold text-muted uppercase tracking-wide py-3 px-4">
              {t('dataProductsGovernance.usersAccessRightFeature')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs font-semibold text-muted uppercase tracking-wide py-3 px-4">
              {t('dataProductsGovernance.usersTeamsFeature')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs font-semibold text-muted uppercase tracking-wide py-3 px-4">
              {t('dataProductsGovernance.usersOrganizationsFeature')}
            </TableHeaderCell>
          </TableRow>
        </TableHead>

        <TableBody>
          {rows.map((user: DataProductUserInstance, k: number) => (
            <TableRow
              key={k}
              className="border-t border-gray-200 hover:bg-gray-50 transition-colors duration-150"
            >
              <TableCell className="py-3 px-4">
                <div className="flex items-center gap-2.5">
                  <Avatar name={user.username} size="xs" />
                  <span className="text-sm font-medium text-ink">
                    {user.username}
                  </span>
                </div>
              </TableCell>
              <TableCell className="py-3 px-4">
                <div className="flex flex-wrap gap-1">
                  {user.permissions.map((p, i) => (
                    <PermissionBadge key={i} permission={p} />
                  ))}
                </div>
              </TableCell>
              <TableCell className="py-3 px-4 text-sm text-muted">
                {user.user_teams.length > 0 ? user.user_teams.join(', ') : '—'}
              </TableCell>
              <TableCell className="py-3 px-4 text-sm text-muted">
                {user.user_organizations.length > 0
                  ? user.user_organizations.join(', ')
                  : '—'}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
