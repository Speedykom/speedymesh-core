interface User {
  username: string;
  first_name: string;
  last_name: string;
  team: string;
}

export interface AccessRequest {
  id: string;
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

export interface OrganizationResponse {
  organization_name: string;
  organization_admin: {
    id: string;
    username: string;
    firstName?: string;
    lastName?: string;
    email: string;
  }[];
  teams_count: number;
  teams: {
    attributes: any;
    id: string;
    name: string;
    pending_invitation?: {
      email: string;
    };
    member_count?: number;
  }[];
}

export interface OrganizationUpdateApiResponse {
  message: {
    id: string;
    name: string;
    path: string;
    subGroupCount: number;
    subGroups: any[];
    attributes: Record<string, unknown>;
    realmRoles: any[];
    clientRoles: Record<string, unknown>;
    access: {
      view: boolean;
      viewMembers: boolean;
      manageMembers: boolean;
      manage: boolean;
      manageMembership: boolean;
    };
  };
}

export interface CreateTeamRequest {
  team_name: string;
  team_admin_id?: string;
  organization_name: string;
}

export interface TeamResponse {
  team: {
    id: string;
    name: string;
    path: string;
    parentId: string;
    subGroupCount: number;
    subGroups: any[];
    attributes: {
      team_admin: string[];
    };
    realmRoles: string[];
    clientRoles: Record<string, any>;
    access: {
      view: boolean;
      viewMembers: boolean;
      manageMembers: boolean;
      manage: boolean;
      manageMembership: boolean;
    };
  };
}

export interface TeamMemberResponse {
  team: {
    id: string;
    name: string;
    path: string;
    parentId: string;
    subGroupCount: number;
    subGroups: any[];
    attributes: {
      team_admin: string[];
    };
    realmRoles: string[];
    clientRoles: Record<string, any>;
    access: {
      view: boolean;
      viewMembers: boolean;
      manageMembers: boolean;
      manage: boolean;
      manageMembership: boolean;
    };
  };
  members: {
    id: string;
    username: string;
    firstName: string;
    lastName: string;
    email: string;
    emailVerified: boolean;
    attributes: {
      locale: string[];
    };
    createdTimestamp: number;
    enabled: boolean;
    totp: boolean;
    disableableCredentialTypes: string[];
    requiredActions: string[];
    notBefore: number;
    realm_roles: {
      name: string;
    }[];
  }[];
  // The parent organisation's admin, resolved server-side so team admins can
  // display it without the super_admin-only /organizations/{id}/ endpoint.
  organization_admin?: {
    id: string;
    username: string;
    firstName?: string;
    lastName?: string;
    email?: string;
  } | null;
}

export interface createMemberBody {
  username: string;
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  realm_role: string;
  team?: string;
}

export interface TeamsOfOrganizationAdminResponse {
  organization_name: string;
  user: {
    id: string;
    username: string;
    full_name: string;
  };
  teams: {
    id: string;
    name: string;
    path: string;
    subGroupCount: number;
    subGroups: Array<{
      id: string;
      name: string;
      path: string;
      parentId: string;
      subGroupCount: number;
      subGroups: Array<{}>;
      attributes: {
        [key: string]: string[];
      };
      realmRoles: string[];
      clientRoles: {
        [key: string]: string[];
      };
      access: {
        view: boolean;
        viewMembers: boolean;
        manageMembers: boolean;
        manage: boolean;
        manageMembership: boolean;
      };
    }>;
    attributes: {
      [key: string]: string[];
    };
    realmRoles: string[];
    clientRoles: {
      [key: string]: string[];
    };
    access: {
      view: boolean;
      viewMembers: boolean;
      manageMembers: boolean;
      manage: boolean;
      manageMembership: boolean;
    };
  };
}

export interface TeamMemberOfTeamAdminResponse {
  team: {
    id: string;
    name: string;
    path: string;
    parentId: string;
    subGroupCount: number;
    subGroups: string[];
    attributes: { [key: string]: string[] };
    realmRoles: string[];
    clientRoles: { [key: string]: string[] };
    access: {
      view: boolean;
      viewMembers: boolean;
      manageMembers: boolean;
      manage: boolean;
      manageMembership: boolean;
    };
  };
  members: Array<{
    id: string;
    username: string;
    firstName: string;
    lastName: string;
    email: string;
    emailVerified: boolean;
    attributes: { [key: string]: string[] };
    createdTimestamp: number;
    enabled: boolean;
    totp: boolean;
    disableableCredentialTypes: string[];
    requiredActions: string[];
    notBefore: number;
    realm_roles: Array<{ name: string }>;
  }>;
}

export interface UserResponse {
  users: Array<{
    id: string;
    username: string;
    firstName: string;
    lastName: string;
    email: string;
    emailVerified: boolean;
    attributes: {
      locale: string[];
      [key: string]: any;
    };
    createdTimestamp: number;
    enabled: boolean;
    totp: boolean;
    disableableCredentialTypes: string[];
    requiredActions: string[];
    notBefore: number;
    access: {
      manageGroupMembership: boolean;
      view: boolean;
      mapRoles: boolean;
      impersonate: boolean;
      manage: boolean;
    };
    realm_role: string[];
    organization?: { id: string | null; name: string } | null;
    team?: { id: string | null; name: string } | null;
  }>;
}
export interface UserWithNoTeams {
  users: never[];
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  email: string;
}

export interface UserRealmRoleResponse {
  user_data: {
    role: string;
    realm_roles: string[];
    user_id?: string;
  };
}

export interface InvitationItem {
  id: string;
  invited_email: string;
  invited_role: string;
  inviter_role: string;
  target_id: string | null;
  status: 'pending' | 'accepted' | 'expired' | 'cancelled';
  created_at: string;
  expires_at: string;
}

export interface InvitationsResponse {
  invitations: InvitationItem[];
}
export interface OrganizationMap {
  organizations: {
    id: string;
    name: string;
    path: string;
  }[];
  data_product_count: number;
  data_contract_count: number;
  agreements: {
    organization_pair: string[];
    agreements: {
      resource: string;
      resource_name: string;
      resource_type: string;
      requester: string;
      status: string;
      creation_date: string;
      access_scope: string;
      purpose: string;
      direction: string;
      organizations: string[];
    }[];
    count: number;
  }[];
}
