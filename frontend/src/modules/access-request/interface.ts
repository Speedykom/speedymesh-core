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
    status: 'PENDING' | 'APPROVED' | 'DENIED';
    purpose: string;
    access_scope: 'SINGLE_USER' | 'TEAM';
    can_cancel: boolean;
  }

  export interface AccessRequestsResponse {
    requests: AccessRequest[];
    error?: string;
    message?: string;
  }
