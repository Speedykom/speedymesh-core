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
}

export type {
  ActivityItem,
  RecentActivityResponse,
} from '@/modules/superadmin-dashboard/interface';
