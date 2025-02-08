interface User {
  username: string;
  first_name: string;
  last_name: string;
  team: string;
}

export interface AccessRequest {
  user: User;
  data_product: string;
}

export interface AccessRequests {
  access_requests: AccessRequest[];
}

export interface Team {
  id: string;
  name: string;
  path: string;
  parentId: string;
  subGroups: any[];
}

export interface ListTeamsResponse {
  organizations: Team[];
}

export interface UsersWithRoles {
  users: {
    id: string;
    username: string;
  };
}

export interface Organization {
  organization_name: string;
  organization_admin: string;
}
