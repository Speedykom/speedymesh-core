import type { TourGroup } from '../../redux/TourSlice';

/** The translation key of each tour step's title, in the order of the steps in
 * its group (the same order as `groupSteps` in SuperAdminTour.tsx and as the
 * step list in backend/tour_assistant/views.py).
 *
 * The tour assistant only says which step answers a question. The sentence the
 * admin reads is built from these keys, so it follows the interface language. */
export const STEP_TITLE_KEYS: Record<TourGroup, string[]> = {
  dashboard: [
    'superAdminTour.kpis.title',
    'superAdminTour.growthChart.title',
    'superAdminTour.recentActivity.title',
    'superAdminTour.accounts.title',
  ],
  accounts: [
    'superAdminTour.inviteUser.title',
    'superAdminTour.inviteEmail.title',
    'superAdminTour.inviteOrgSelector.title',
    'superAdminTour.inviteMessage.title',
    'superAdminTour.inviteLanguage.title',
    'superAdminTour.inviteSend.title',
    'superAdminTour.accountsTable.title',
    'superAdminTour.accountsFilters.title',
    'superAdminTour.pendingInvitations.title',
    'superAdminTour.pendingInvitationsTable.title',
    'superAdminTour.organizations.title',
  ],
  organizations: [
    'superAdminTour.createOrg.title',
    'superAdminTour.createOrgName.title',
    'superAdminTour.createOrgAdminSelector.title',
    'superAdminTour.createOrgSubmit.title',
    'superAdminTour.organizationsTable.title',
    'superAdminTour.organizationsFilters.title',
    'superAdminTour.orgMapOverview.title',
    'superAdminTour.orgMapZoom.title',
    'superAdminTour.orgMapLegend.title',
  ],
};

/** The title key of one step, or null for a step this table does not know. */
export function stepTitleKey(
  group: TourGroup,
  stepIndex: number
): string | null {
  return STEP_TITLE_KEYS[group]?.[stepIndex] ?? null;
}

/** A message when the real button of the form the tour is walking through is
 * disabled, else null. The tour asks the button itself, so it can never let
 * the admin on to a last step whose button cannot be clicked: the form's own
 * rule decides, not a copy of it. */
export function disabledButtonError(
  testId: string,
  message: string
): string | null {
  const button = document.querySelector<HTMLButtonElement>(
    `[data-testid="${testId}"]`
  );
  return button?.disabled ? message : null;
}
