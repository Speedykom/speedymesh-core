// Pure role and identity rules for the dataspace screens, kept free of React
// and Redux for independent consumers. hooks.tsx wires them to
// /myrealmrole/ and the module flag.
//
// dataspace_user and dataspace_manager are
// additive realm roles held alongside the primary one, and team review
// belongs to team_admin. So every flag here reads the full realm_roles list,
// never the single primary `role` field /myrealmrole/ also returns.

// Who gets the dataspace section, in short: someone in an organization that has
// joined and who holds at least one role that opens part of it (see
// hasAnyDataspaceRole). Everyone else (the module is off, the organization has
// not joined, or the person holds no dataspace role at all) is treated alike:
// no switcher entry, no sidebar links, and every dataspace address shows the
// unauthorized page. See dataspaceAccess below.

export interface DataspaceRoleFlags {
  isUser: boolean;
  isManager: boolean;
  isTeamAdmin: boolean;
  isOrgAdmin: boolean;
  inDataspace: boolean;
  suspended?: boolean;
}

// What /myrealmrole/ answered: its realm_roles list, or the error it failed
// with. Mirrors the RTK Query result fields hooks.tsx passes in.
export interface RealmRoleResult {
  realmRoles: readonly string[] | undefined;
  error: unknown;
}

// /myrealmrole/ answers 404 ("no roles found for the user") for someone who
// holds no realm role at all. That is an answer, not a failure: the person
// simply has no roles. It wins over realmRoles because RTK Query keeps the
// last successful data when a refetch fails, and a 404 on refetch means
// every role was just taken away. Any other error keeps the last known
// roles (a blip while polling shouldn't empty the page), or leaves them
// unknown (undefined) when none ever loaded.
export function realmRolesFrom({
  realmRoles,
  error,
}: RealmRoleResult): readonly string[] | undefined {
  if (
    typeof error === 'object' &&
    error !== null &&
    (error as { status?: unknown }).status === 404
  ) {
    return [];
  }
  return realmRoles;
}

// The dataspace is on for a person only when the deployment has the module and
// their organization has joined it, meaning it has a sovereign tenant
// (SPEED-1445). /myrealmrole/ answers `dataspace_joined`; while it is unknown
// (loading, an older backend) the section stays on, since the endpoints
// behind it refuse anyway and hiding it wrongly would lock people out.
export function dataspaceAvailable(
  moduleEnabled: boolean,
  joined: boolean | undefined
): boolean {
  return moduleEnabled && joined !== false;
}

export function dataspaceSuspended(
  moduleEnabled: boolean,
  joined: boolean | undefined,
  suspended: boolean | undefined
): boolean {
  return moduleEnabled && joined === false && suspended === true;
}

// Unknown roles (still loading, or a failed request) grant nothing: every
// flag fails closed.
export function dataspaceRoleFlags(
  realmRoles: readonly string[] | undefined,
  inDataspace: boolean
): DataspaceRoleFlags {
  const roles = realmRoles ?? [];
  return {
    isUser: roles.includes('dataspace_user'),
    isManager: roles.includes('dataspace_manager'),
    isTeamAdmin: roles.includes('team_admin'),
    isOrgAdmin: roles.includes('organization_admin'),
    inDataspace,
  };
}

// Any role that opens part of the dataspace section. team_admin counts: a
// team admin without a dataspace role still reviews their team's
// submissions in Team approvals.
export function hasAnyDataspaceRole(flags: DataspaceRoleFlags): boolean {
  return flags.isUser || flags.isManager || flags.isTeamAdmin;
}

// The realm roles that open each dataspace screen, shared by the sidebar
// (branding.ts anyRealmRole) and the page gates so the two cannot disagree.
export const DATASPACE_MEMBER_ROLES = ['dataspace_user', 'dataspace_manager'];
export const DATASPACE_MANAGER_ROLES = ['dataspace_manager'];
export const DATASPACE_TEAM_REVIEW_ROLES = ['team_admin'];

// Whether the viewer sees the whole organization's activity in Audit, not only
// their teams'. Only the dataspace roles open Audit (DATASPACE_MEMBER_ROLES):
// the manager sees the organization, a dataspace user their teams. An
// organization admin sees it through the manager role their organization
// gives them, never through organization_admin alone.
export function seesOrganizationActivity(flags: DataspaceRoleFlags): boolean {
  return flags.isManager;
}

// Self-checks compare user IDs, never display names (ADR §4): two people may
// share a name, and a name can change. A reviewer must be neither the
// drafter nor, at the organization stage, the team reviewer who forwarded
// it. An unknown current user ID matches nobody, so isOwnSubmission and
// isOwnForward are false, and canReviewSubmission is false too: nobody may
// decide anything until we know who they are.
interface ReviewedSubmission {
  // Blank for a publication made before drafting recorded the drafter; the
  // backend refuses the drafter regardless.
  submittedById?: string;
  // Only set once a team reviewer has forwarded it to the organization stage.
  forwardedById?: string;
}

export function isOwnSubmission(
  submission: ReviewedSubmission | null | undefined,
  currentUserId: string | undefined
): boolean {
  return (
    !!submission &&
    !!currentUserId &&
    submission.submittedById === currentUserId
  );
}

export function isOwnForward(
  submission: ReviewedSubmission | null | undefined,
  currentUserId: string | undefined
): boolean {
  return (
    !!submission &&
    !!currentUserId &&
    submission.forwardedById === currentUserId
  );
}

export function canReviewSubmission(
  submission: ReviewedSubmission | null | undefined,
  currentUserId: string | undefined
): boolean {
  return (
    !!submission &&
    !!currentUserId &&
    !isOwnSubmission(submission, currentUserId) &&
    !isOwnForward(submission, currentUserId)
  );
}

const ROLE_FLAG: Record<string, keyof DataspaceRoleFlags> = {
  dataspace_user: 'isUser',
  dataspace_manager: 'isManager',
  team_admin: 'isTeamAdmin',
  organization_admin: 'isOrgAdmin',
};

export function holdsAnyRole(
  flags: DataspaceRoleFlags,
  roles: readonly string[]
): boolean {
  return roles.some((role) => {
    const flag = ROLE_FLAG[role];
    return !!flag && flags[flag] === true;
  });
}

// What a gated dataspace page shows, in order: nothing while the module is
// off, the organization has not joined, or the person holds no dataspace role
// at all (the section is not theirs, so it is treated exactly like a
// deployment with no dataspace), why when its access is suspended, the loader
// until roles arrive (never "unauthorized" for someone whose roles we don't
// know yet), and "unauthorized" for someone who has a role, just not one this
// page needs. No allowedRoles means any dataspace role will do.
export type DataspaceAccess =
  | 'off'
  | 'suspended'
  | 'loading'
  | 'denied'
  | 'allowed';

export function dataspaceAccess(
  flags: DataspaceRoleFlags & { isLoading: boolean },
  allowedRoles?: readonly string[]
): DataspaceAccess {
  if (!flags.inDataspace) return flags.suspended ? 'suspended' : 'off';
  if (flags.isLoading) return 'loading';
  if (!hasAnyDataspaceRole(flags)) return 'off';
  if (allowedRoles && !holdsAnyRole(flags, allowedRoles)) return 'denied';
  return 'allowed';
}

// Whether the Dataspace workspace is offered in the switcher. Also while the
// roles are still loading, so a manager is not shown a bare "back" button first.
export function dataspaceOffered(access: DataspaceAccess): boolean {
  return access === 'allowed' || access === 'loading';
}

// Whether the dataspace sidebar lists its links. Someone the section is hidden
// from, or whose organization is suspended, gets only the note, never a link
// that leads to the unauthorized page.
export function dataspaceNavListed(access: DataspaceAccess): boolean {
  return access !== 'off' && access !== 'suspended';
}
