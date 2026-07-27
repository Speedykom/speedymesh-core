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

export interface ActivityItem {
  id: string;
  event_type: string;
  user_name: string;
  user_email: string;
  resource_type: string;
  resource_name: string;
  timestamp: string;
  metadata: Record<string, unknown>;
}

export interface RecentActivityResponse {
  activities: ActivityItem[];
  total_count: number;
}

// Pagination args for the recent-activity endpoints (server-side limit/offset).
export interface ActivityQueryArgs {
  limit?: number;
  offset?: number;
}
