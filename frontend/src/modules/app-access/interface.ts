export interface AppEntry {
  id: string;
  label: string;
}

export interface AppMember {
  id: string;
  name: string;
}

export interface RoleGrant {
  id: number;
  subject: string;
  role: string;
  name: string | null;
}

export interface RoleOption {
  id: string;
  /** English and French labels of the app's role catalogue. */
  labels: { en?: string; fr?: string };
}

export interface AppAccessScope {
  appId: string;
  organizationId: string;
}

export interface GrantInput extends AppAccessScope {
  subject: string;
  role: string;
}

export interface RevokeInput extends AppAccessScope {
  grantId: number;
}

/** What Core's relay answers when the app refused or could not be asked. */
export interface RelayError {
  outcome: 'refused' | 'unknown' | 'not_sent';
  code: string;
}
