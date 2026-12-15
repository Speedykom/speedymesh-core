export interface DashboardStats {
  org_count: number;
  user_count: number;
  admin_count: number;
  pending_count: number;
}

export interface MonthlyStats {
  months: string[]; // "YYYY-MM" strings
  series: {
    organisations: number[];
    users: number[];
    products: number[];
  };
}

// One summary line of a dashboard's recent activity. Strictly a summary: the
// full record, with its metadata, is on the audit trail. user_name and
// resource_name are empty when the event has no name to show.
export interface ActivityItem {
  id: string;
  event_type: string;
  user_name: string;
  resource_type: string;
  resource_name: string;
  outcome?: string;
  timestamp: string;
}

export interface RecentActivityResponse {
  activities: ActivityItem[];
  total_count: number;
}

// Pagination args for the recent-activity endpoint (server-side limit/offset).
export interface ActivityQueryArgs {
  limit?: number;
  offset?: number;
}
