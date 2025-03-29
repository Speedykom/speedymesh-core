export interface AccessRequest {
    id: string;
    requester: string;
    requester_team: string;
    resource: string;
    resource_team: string;
    resource_type: string;
    creation_date: string;
    status: string;
    access_type: string;
    resource_name: string;
    user_language: string;
    access_scope: string;
    purpose?: string;
    can_cancel?: boolean;
  }
