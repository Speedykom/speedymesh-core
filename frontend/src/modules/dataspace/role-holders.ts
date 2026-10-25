import type {
  DataspaceRoleHolder,
  DataspaceRoleName,
} from './dataspace-roles-api';

// A team's admin is the person recorded on the team's own group: the fourth
// value of its `team_admin` attribute is the user id. It is the same value the
// backend trusts when it decides who the organization admin sees as a team admin.
export function teamAdminId(team: {
  attributes?: { team_admin?: unknown[] } | null;
}): string | null {
  const recorded = team.attributes?.team_admin;
  const id = Array.isArray(recorded) ? recorded[3] : undefined;
  return typeof id === 'string' && id ? id : null;
}

export function holderOf(
  rows: DataspaceRoleHolder[] | undefined,
  userId: string | null
): DataspaceRoleHolder | undefined {
  if (!userId) return undefined;
  return rows?.find((row) => row.user_id === userId);
}

// The organization admin's own row: the one that says whether they hold the
// Dataspace Manager role.
export function ownRow(
  rows: DataspaceRoleHolder[] | undefined
): DataspaceRoleHolder | undefined {
  return rows?.find((row) => row.self);
}

// People other than the organization admin who hold the Dataspace Manager role.
// Only the organization admin holds it, so these are listed apart, to take it
// away (a team admin who held it before this model, for instance).
export function otherManagerHolders(
  rows: DataspaceRoleHolder[] | undefined
): DataspaceRoleHolder[] {
  return (rows ?? []).filter((row) => !row.self && row.dataspace_manager);
}

// What the switch may do for a row and a role. A role that is held can always
// be taken away; one that is not held can only be given while the backend says
// so (the organization has joined and the person is in one organization).
export function switchState(
  row: {
    can_grant: boolean;
    can_remove: boolean;
    reason?: string;
  } & Partial<Record<DataspaceRoleName, boolean>>,
  role: DataspaceRoleName
): { disabled: boolean; reason?: string } {
  if (row[role]) {
    return row.can_remove
      ? { disabled: false }
      : { disabled: true, reason: row.reason };
  }
  return row.can_grant
    ? { disabled: false }
    : { disabled: true, reason: row.reason };
}

// The translated text for why a role cannot be given, by the backend's
// reason_code. A code missing here falls back to the backend's English text.
const REASON_KEYS: Record<string, string> = {
  organization_not_joined: 'dataspaceRoles.reasons.notJoined',
  tenant_suspended: 'dataspaceRoles.reasons.suspended',
  member_in_multiple_organizations:
    'dataspaceRoles.reasons.severalOrganizations',
};

export function reasonKeyOf(row: DataspaceRoleHolder): string | undefined {
  return row.reason_code ? REASON_KEYS[row.reason_code] : undefined;
}

export type RoleChangeFailure =
  | { kind: 'gone' }
  | { kind: 'refused'; message: string }
  | { kind: 'other' };

// A 404 means the person or the organization is no longer available to the
// admin; a 409 carries the backend's own explanation; anything else is generic.
export function roleChangeFailure(error: unknown): RoleChangeFailure {
  const status = (error as { status?: unknown } | null)?.status;
  if (status === 404) return { kind: 'gone' };
  if (status === 409) {
    const message = (error as { data?: { error?: unknown } }).data?.error;
    if (typeof message === 'string' && message) {
      return { kind: 'refused', message };
    }
  }
  return { kind: 'other' };
}
