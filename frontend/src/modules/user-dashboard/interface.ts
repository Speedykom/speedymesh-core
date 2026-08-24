export interface UserDashboardStats {
  my_data_products: number;
  products_can_access: number;
  pending_access_requests: number;
  active_pipelines: number;
  access_granted: number;
  requests_declined: number;
  products_in_hub: number;
}

export interface UserMonthlyStats {
  months: string[];
  series: {
    my_products: number[];
    pipeline_runs: number[];
    requests_sent: number[];
  };
}

export type {
  ActivityQueryArgs,
  RecentActivityResponse,
} from '@/modules/superadmin-dashboard/interface';
