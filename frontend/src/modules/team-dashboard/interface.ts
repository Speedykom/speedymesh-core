export interface TeamDashboardStats {
  pipeline_count: number;
  data_product_count: number;
  data_contract_count: number;
  pending_access_requests: number;
  pipeline_failures: number;
  products_with_errors: number;
  inbound_requests: number;
  outbound_requests: number;
  team_member_count: number;
}

export interface TeamMonthlyStats {
  months: string[];
  series: {
    pipeline_runs: number[];
    products: number[];
    contracts: number[];
  };
}

export interface TeamInboundRequest {
  id: string;
  requester: string;
  requester_name: string;
  resource_name: string;
  requester_team_name: string;
  status: string;
  created_at: string;
}

export interface TeamInboundRequestsResponse {
  requests: TeamInboundRequest[];
}

export type {
  ActivityItem,
  ActivityQueryArgs,
  RecentActivityResponse,
} from '@/modules/superadmin-dashboard/interface';
