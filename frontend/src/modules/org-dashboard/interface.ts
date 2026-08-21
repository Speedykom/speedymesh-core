export interface OrgDashboardStats {
  team_count: number;
  member_count: number;
  pending_count: number;
  team_admin_count: number;
}

export interface OrgMonthlyStats {
  months: string[];
  series: {
    teams: number[];
    members: number[];
    invitations: number[];
  };
  meta?: {
    // Per-month flag: true while that month's member count still includes
    // disabled users, false once it doesn't (SPEED-570). Lets the chart
    // annotate the month the counting definition changed, instead of
    // implying the whole series was measured the same way throughout.
    member_counts_disabled_users?: boolean[];
  };
}

export type {
  ActivityItem,
  RecentActivityResponse,
} from '@/modules/superadmin-dashboard/interface';
