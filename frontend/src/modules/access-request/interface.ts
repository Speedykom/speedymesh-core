// src/interface.ts
export interface AccessRequest {
  id: string;
  resource: {
    id: string;
    name: string;
    type: string;
  };
  requester: {
    type: string;
    name: string;
    username?: string;
    id?: string;
  };
  created_at: string;
  status: 'PENDING' | 'APPROVED' | 'DENIED';
  purpose: string;
  access_scope: 'SINGLE_USER' | 'TEAM';
  can_cancel: boolean;
}

export interface AccessRequestsResponse {
  requests: AccessRequest[];
}
