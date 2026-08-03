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

const PERMISSION_STYLES: Record<string, { label: string; className: string }> =
  {
    own: {
      label: 'Owner',
      className: 'bg-purple-50 text-purple-700 border border-purple-200',
    },
    edit: {
      label: 'Editor',
      className: 'bg-blue-50 text-blue-700 border border-blue-200',
    },
    consume: {
      label: 'Consumer',
      className: 'bg-green-50 text-green-700 border border-green-200',
    },
  };

function PermissionBadge({ permission }: { permission: string }) {
  const cfg = PERMISSION_STYLES[permission.toLowerCase()] ?? {
    label: permission,
    className: 'bg-gray-50 text-gray-600 border border-gray-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${cfg.className}`}
    >
      {cfg.label}
    </span>
  );
}

function UserAvatar({ username }: { username: string }) {
  const initials = username
    .split(/[\s._-]/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  const colors = [
    'bg-teal-100 text-teal-700',
    'bg-blue-100 text-blue-700',
    'bg-purple-100 text-purple-700',
    'bg-amber-100 text-amber-700',
    'bg-rose-100 text-rose-700',
  ];
  const color = colors[username.charCodeAt(0) % colors.length];

  return (
    <span
      className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-semibold shrink-0 ${color}`}
    >
      {initials || '?'}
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
        <div className="w-7 h-7 border-2 border-teal-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="bg-white rounded-[16px] border border-[#e5e7eb] overflow-hidden min-h-[300px] flex items-center justify-center">
        <div className="flex flex-col items-center text-center w-[380px] px-4">
          <div className="w-20 h-20 bg-teal-50 rounded-[16px] flex items-center justify-center mb-6">
            <ShieldOff className="w-10 h-10 text-teal-600" />
          </div>
          <h3
            className="text-[22px] font-normal leading-8 text-[#1f2937] mb-3"
            style={{ letterSpacing: '-0.6px' }}
          >
            {t('dataProductsGovernance.noUsersTitle') || 'No Users With Access'}
          </h3>
          <p className="text-[14px] text-[#6b7280] leading-6">
            {t('dataProductsGovernance.noUsersDesc') ||
              'No users have been granted access to this data product yet.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-[#e5e7eb] overflow-hidden">
      <Table>
        <TableHead>
          <TableRow className="bg-[#f9fafb]">
            <TableHeaderCell className="text-xs font-semibold text-[#717171] uppercase tracking-wide py-3 px-4">
              {t('dataProductsGovernance.usersNameFeature')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs font-semibold text-[#717171] uppercase tracking-wide py-3 px-4">
              {t('dataProductsGovernance.usersAccessRightFeature')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs font-semibold text-[#717171] uppercase tracking-wide py-3 px-4">
              {t('dataProductsGovernance.usersTeamsFeature')}
            </TableHeaderCell>
            <TableHeaderCell className="text-xs font-semibold text-[#717171] uppercase tracking-wide py-3 px-4">
              {t('dataProductsGovernance.usersOrganizationsFeature')}
            </TableHeaderCell>
          </TableRow>
        </TableHead>

        <TableBody>
          {rows.map((user: DataProductUserInstance, k: number) => (
            <TableRow
              key={k}
              className="border-t border-[#e5e7eb] hover:bg-[#f9fafb] transition-colors duration-150"
            >
              <TableCell className="py-3 px-4">
                <div className="flex items-center gap-2.5">
                  <UserAvatar username={user.username} />
                  <span className="text-sm font-medium text-[#0b0b0b]">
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
              <TableCell className="py-3 px-4 text-sm text-[#717171]">
                {user.user_teams.length > 0 ? user.user_teams.join(', ') : '—'}
              </TableCell>
              <TableCell className="py-3 px-4 text-sm text-[#717171]">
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
