export interface AccessRequestResource {
  id: string;
  name: string;
  type: string;
}

export interface RequesterInfo {
  type: 'user' | 'team';
  name: string;
  username?: string;
  id?: string;
}

export interface AccessRequest {
  id: string;
  resource: AccessRequestResource;
  requester: RequesterInfo;
  created_at: string;
  status: 'PENDING' | 'APPROVED' | 'DENIED' | 'REVOKED';
  purpose: string;
  access_scope: 'SINGLE_USER' | 'TEAM';
  can_cancel: boolean;
  owner_name?: string;
  response_notes?: string;
  updated_at?: string;
}

export interface AccessRequestsResponse {
  requests: AccessRequest[];
  error?: string;
  message?: string;
}

export interface IncomingAccessRequestUser {
  username: string;
  first_name: string;
  last_name: string;
  team: string;
}

export interface IncomingAccessRequest {
  id: string;
  user: IncomingAccessRequestUser;
  data_product: string;
  data_product_id: string;
  purpose: string;
  status: 'PENDING' | 'APPROVED' | 'DENIED' | 'REVOKED';
  access_scope: 'SINGLE_USER' | 'TEAM';
  created_at: string;
  response_notes?: string;
  updated_at?: string;
}

export interface IncomingAccessRequestsResponse {
  access_requests: IncomingAccessRequest[];
}

// The places that carry a "new" badge. Opening one marks it as seen.
export type BadgePlace =
  | 'requests_received'
  | 'requests_mine'
  | 'products_team'
  | 'products_granted'
  | 'contracts_granted';

export interface BadgeCountsResponse {
  access_requests: { received: number; mine: number };
  data_products: { team: number; granted: number };
  data_contracts: { granted: number };
}
