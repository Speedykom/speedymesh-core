import type {
  SearchAccess,
  SearchHit,
  SearchNamed,
} from '@/modules/search/interface';

export type DiscoverType =
  | 'data_product'
  | 'data_contract'
  | 'dashboard'
  | 'pipeline'
  | 'user'
  | 'organization'
  | 'team';

export type DiscoverAccessStatus =
  | 'owner'
  | 'team'
  | 'granted'
  | 'pending'
  | 'denied'
  | 'revoked'
  | 'not_requested'
  | 'unknown'
  | SearchAccess;

export interface DiscoverHit extends Omit<SearchHit, 'type'> {
  type: DiscoverType;
  access: SearchAccess;
  access_status: DiscoverAccessStatus | null;
}

export interface DiscoverTypeSummary {
  type: DiscoverType;
  count: number;
  truncated: boolean;
  incomplete: boolean;
}

export interface DiscoverSummary {
  types: DiscoverTypeSummary[];
  domains: Array<SearchNamed & { count: number; truncated: boolean }>;
  incomplete: boolean;
}

export interface DiscoverResponse {
  type: DiscoverType;
  total: number;
  truncated: boolean;
  incomplete: boolean;
  page: number;
  page_size: number;
  results: DiscoverHit[];
}

export interface DiscoverParams {
  type: DiscoverType;
  domain?: string;
  page?: number;
  pageSize?: number;
}
