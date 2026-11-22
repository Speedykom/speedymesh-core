import type { ReactNode } from 'react';

// The pill a person's platform role is shown in: its colour and icon say the
// role at a glance, the label names it. Shared by the accounts page and the
// audit trail's event detail.

const UserIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
    <circle cx="12" cy="7" r="4" />
  </svg>
);

const ShieldIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
  </svg>
);

const OrgBuildingIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect width="16" height="20" x="4" y="2" rx="2" ry="2" />
    <path d="M9 22v-4h6v4" />
    <path d="M8 6h.01" />
    <path d="M16 6h.01" />
    <path d="M12 6h.01" />
    <path d="M12 10h.01" />
    <path d="M12 14h.01" />
    <path d="M16 10h.01" />
    <path d="M16 14h.01" />
    <path d="M8 10h.01" />
    <path d="M8 14h.01" />
  </svg>
);

const ROLE_BADGE_CONFIG: Record<
  string,
  { containerClass: string; icon: ReactNode }
> = {
  super_admin: {
    containerClass: 'border-violet-200 bg-violet-50 text-violet-600',
    icon: <ShieldIcon />,
  },
  organization_admin: {
    containerClass: 'border-blue-200 bg-blue-50 text-blue-600',
    icon: <OrgBuildingIcon />,
  },
  team_admin: {
    containerClass: 'border-emerald-200 bg-emerald-50 text-emerald-600',
    icon: <UserIcon />,
  },
  standard_user: {
    containerClass: 'border-gray-300 bg-gray-50 text-gray-500',
    icon: <UserIcon />,
  },
};

export default function RoleBadge({
  role,
  label,
}: {
  role: string;
  label: string;
}) {
  const cfg = ROLE_BADGE_CONFIG[role] ?? {
    containerClass: 'border-gray-200 bg-gray-50 text-gray-400',
    icon: <UserIcon />,
  };
  return (
    <span
      title={label}
      className={`inline-flex max-w-full items-center gap-1.5 px-2.5 py-1 rounded-full border text-[13px] font-medium ${cfg.containerClass}`}
    >
      <span className="flex-shrink-0">{cfg.icon}</span>
      <span className="truncate">{label}</span>
    </span>
  );
}
