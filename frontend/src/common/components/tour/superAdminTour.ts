import type { TFunction } from 'i18next';
import type { Step } from 'react-joyride';
import {
  Activity,
  Building2,
  LayoutDashboard,
  Languages,
  Link2,
  Mail,
  MapPin,
  MessageSquare,
  Plus,
  SlidersHorizontal,
  Table2,
  TrendingUp,
  UserPlus,
  Users,
  ZoomIn,
} from 'lucide-react';
import { EMAIL_RE } from '@/common/components/SuperAdmin/shared/types';
import { disabledButtonError } from './tourSteps';
import type { RoleTour, WithPageState } from './tourRoles';

// The super admin's guided tour: its three pages (dashboard, accounts,
// organizations), their steps and the guided tasks of the tour assistant. The
// tour engine (GuidedTour.tsx) knows nothing of these, it reads this
// definition (see tourRoles.ts).

// Bump this whenever the tour's steps change meaningfully (new steps,
// materially different content) — it resets the "seen" flag for everyone,
// so returning admins get the auto-start again instead of silently missing
// what's new. Bumped from the original shallow tour to this deeper one.
const TOUR_VERSION = 2;

/** The translation key of each tour step's title, in the order of the steps in
 * its group (the same order as the steps below and as the step list in
 * backend/tour_assistant/views.py). */
export const SUPER_ADMIN_STEP_TITLE_KEYS: RoleTour['stepTitleKeys'] = {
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

// Which (group, [ordered absolute indices]) sequence an interactive task
// walks through that group's full step list — NOT necessarily the same
// order the regular "Take a tour" visits them in. invite_user's own order
// here (button, email, message, language, then the required organization
// step, then send) matches the real form's actual visual field order
// (InviteAdminFields renders email → message → language, and the
// organization selector — required, unlike message — only afterward, per
// InviteUserModal's JSX in accounts/index.tsx) rather than the plain
// group-step order below, which the regular tour still uses unchanged.
// Keep in sync with the `task` tag on the backend's TOUR_STEPS
// (backend/tour_assistant/views.py) and with the step indices below.
const TASK_ORDER: RoleTour['taskOrder'] = {
  invite_user: { group: 'accounts', indices: [0, 1, 3, 4, 2, 5] },
  // create_organization's groupSteps order already matches the real form
  // (name, then admin selector, then create) — no reordering needed here.
  create_organization: { group: 'organizations', indices: [0, 1, 2, 3] },
};

const buildSteps = (
  t: TFunction,
  withPageState: WithPageState
): NonNullable<ReturnType<RoleTour['buildSteps']>> =>
  ({
    dashboard: [
      {
        target: '[data-testid="home-kpi-cards"]',
        title: t('superAdminTour.kpis.title'),
        content: t('superAdminTour.kpis.content'),
        placement: 'bottom',
        skipBeacon: true,
        data: { icon: LayoutDashboard },
      },
      {
        target: '[data-testid="home-growth-chart"]',
        title: t('superAdminTour.growthChart.title'),
        content: t('superAdminTour.growthChart.content'),
        placement: 'top',
        skipBeacon: true,
        data: { icon: TrendingUp },
      },
      {
        target: '[data-testid="home-recent-activity"]',
        title: t('superAdminTour.recentActivity.title'),
        content: t('superAdminTour.recentActivity.content'),
        placement: 'top',
        skipBeacon: true,
        data: { icon: Activity },
      },
      {
        target: '[data-testid="nav-accounts"]',
        title: t('superAdminTour.accounts.title'),
        content: t('superAdminTour.accounts.content'),
        placement: 'right',
        skipBeacon: true,
        data: { icon: Users },
      },
    ],
    accounts: [
      {
        target: '[data-testid="invite-user-button"]',
        title: t('superAdminTour.inviteUser.title'),
        content: t('superAdminTour.inviteUser.content'),
        placement: 'bottom',
        skipBeacon: true,
        data: { icon: UserPlus },
        before: withPageState({}),
      },
      {
        target: '[data-testid="invite-email-input"]',
        title: t('superAdminTour.inviteEmail.title'),
        content: t('superAdminTour.inviteEmail.content'),
        placement: 'right',
        skipBeacon: true,
        data: { icon: Mail },
        before: withPageState({ modal: 'invite-user' }),
      },
      {
        target: '[data-testid="invite-org-selector"]',
        title: t('superAdminTour.inviteOrgSelector.title'),
        content: t('superAdminTour.inviteOrgSelector.content'),
        placement: 'right',
        skipBeacon: true,
        data: { icon: Building2 },
        before: withPageState({ modal: 'invite-user' }),
      },
      {
        target: '[data-testid="invite-message-input"]',
        title: t('superAdminTour.inviteMessage.title'),
        content: t('superAdminTour.inviteMessage.content'),
        placement: 'right',
        skipBeacon: true,
        data: { icon: MessageSquare },
        before: withPageState({ modal: 'invite-user' }),
      },
      {
        target: '[data-testid="invite-language-toggle"]',
        title: t('superAdminTour.inviteLanguage.title'),
        content: t('superAdminTour.inviteLanguage.content'),
        placement: 'right',
        skipBeacon: true,
        data: { icon: Languages },
        before: withPageState({ modal: 'invite-user' }),
      },
      {
        target: '[data-testid="invite-send-button"]',
        title: t('superAdminTour.inviteSend.title'),
        content: t('superAdminTour.inviteSend.content'),
        placement: 'top',
        skipBeacon: true,
        data: { icon: UserPlus },
        before: withPageState({ modal: 'invite-user' }),
      },
      {
        target: '[data-testid="accounts-table"]',
        title: t('superAdminTour.accountsTable.title'),
        content: t('superAdminTour.accountsTable.content'),
        placement: 'top',
        skipBeacon: true,
        data: { icon: Table2 },
        before: withPageState({ tab: 'allUsers' }),
      },
      {
        target: '[data-testid="accounts-filter"]',
        title: t('superAdminTour.accountsFilters.title'),
        content: t('superAdminTour.accountsFilters.content'),
        placement: 'bottom',
        skipBeacon: true,
        data: { icon: SlidersHorizontal },
        before: withPageState({ tab: 'allUsers', filterOpen: true }),
      },
      {
        target: '[data-testid="tab-pendingInvitations"]',
        title: t('superAdminTour.pendingInvitations.title'),
        content: t('superAdminTour.pendingInvitations.content'),
        placement: 'bottom',
        skipBeacon: true,
        data: { icon: Mail },
        before: withPageState({ tab: 'pendingInvitations' }),
      },
      {
        target: '[data-testid="accounts-table"]',
        title: t('superAdminTour.pendingInvitationsTable.title'),
        content: t('superAdminTour.pendingInvitationsTable.content'),
        placement: 'top',
        skipBeacon: true,
        data: { icon: Mail },
        before: withPageState({ tab: 'pendingInvitations' }),
      },
      {
        target: '[data-testid="nav-organizations"]',
        title: t('superAdminTour.organizations.title'),
        content: t('superAdminTour.organizations.content'),
        placement: 'right',
        skipBeacon: true,
        data: { icon: Building2 },
        before: withPageState({ tab: 'allUsers' }),
      },
    ],
    organizations: [
      {
        target: '[data-testid="create-org-button"]',
        title: t('superAdminTour.createOrg.title'),
        content: t('superAdminTour.createOrg.content'),
        placement: 'bottom',
        skipBeacon: true,
        data: { icon: Plus },
        before: withPageState({}),
      },
      {
        target: '[data-testid="create-org-name-input"]',
        title: t('superAdminTour.createOrgName.title'),
        content: t('superAdminTour.createOrgName.content'),
        placement: 'right',
        skipBeacon: true,
        data: { icon: Building2 },
        before: withPageState({ modal: 'create-org' }),
      },
      {
        target: '[data-testid="create-org-admin-selector"]',
        title: t('superAdminTour.createOrgAdminSelector.title'),
        content: t('superAdminTour.createOrgAdminSelector.content'),
        placement: 'right',
        skipBeacon: true,
        data: { icon: UserPlus },
        before: withPageState({ modal: 'create-org' }),
      },
      {
        target: '[data-testid="create-org-submit-button"]',
        title: t('superAdminTour.createOrgSubmit.title'),
        content: t('superAdminTour.createOrgSubmit.content'),
        placement: 'top',
        skipBeacon: true,
        data: { icon: Plus },
        before: withPageState({ modal: 'create-org' }),
      },
      {
        target: '[data-testid="organizations-table"]',
        title: t('superAdminTour.organizationsTable.title'),
        content: t('superAdminTour.organizationsTable.content'),
        placement: 'top',
        skipBeacon: true,
        data: { icon: Table2 },
        before: withPageState({}),
      },
      {
        target: '[data-testid="organizations-filter"]',
        title: t('superAdminTour.organizationsFilters.title'),
        content: t('superAdminTour.organizationsFilters.content'),
        placement: 'bottom',
        skipBeacon: true,
        data: { icon: SlidersHorizontal },
        before: withPageState({ filterOpen: true }),
      },
      {
        target: '[data-testid="org-map-section"]',
        title: t('superAdminTour.orgMapOverview.title'),
        content: t('superAdminTour.orgMapOverview.content'),
        placement: 'top',
        skipBeacon: true,
        data: { icon: MapPin },
        before: withPageState({}),
      },
      {
        target: '[data-testid="org-map-canvas"]',
        title: t('superAdminTour.orgMapZoom.title'),
        content: t('superAdminTour.orgMapZoom.content'),
        placement: 'right',
        skipBeacon: true,
        data: { icon: ZoomIn },
        before: withPageState({}),
      },
      {
        target: '[data-testid="org-map-stats"]',
        title: t('superAdminTour.orgMapLegend.title'),
        content: t('superAdminTour.orgMapLegend.content'),
        placement: 'left',
        skipBeacon: true,
        data: { icon: Link2 },
        before: withPageState({}),
      },
    ],
  }) as Record<'dashboard' | 'accounts' | 'organizations', Step[]>;

// Extra tooltip metadata shown only during the tour assistant's
// interactive walkthrough (never during the regular look-only "Take a
// tour", where these targets aren't actually editable) — a short hint
// confirming the field is live, and, for the email step, a check against
// the real input's current value so a blank or invalid answer can't be
// clicked past. Keyed by the step's absolute index within its group's
// full step list (matching TASK_ORDER above).
const interactiveStepData = (
  t: TFunction
): ReturnType<RoleTour['interactiveStepData']> => ({
  invite_user: {
    0: { advanceOnTargetClick: true },
    1: {
      interactiveHint: t('superAdminTour.interactive.typeEmail'),
      getValidationError: () => {
        const el = document.querySelector<HTMLInputElement>(
          '[data-testid="invite-email-input"]'
        );
        const value = el?.value.trim() ?? '';
        if (!value) return t('superAdminTour.interactive.emailRequired');
        if (!EMAIL_RE.test(value))
          return t('superAdminTour.interactive.emailInvalid');
        return null;
      },
    },
    2: {
      interactiveHint: t('superAdminTour.interactive.pickOrg'),
      // Ask the real Send button: it stays disabled until an
      // organization is chosen, so the tour cannot reach the last step
      // with a button that cannot be clicked.
      getValidationError: () =>
        disabledButtonError(
          'invite-send-button',
          t('superAdminTour.interactive.orgRequired')
        ),
    },
    3: { interactiveHint: t('superAdminTour.interactive.typeMessage') },
    4: { interactiveHint: t('superAdminTour.interactive.pickLanguage') },
  },
  create_organization: {
    0: { advanceOnTargetClick: true },
    1: {
      interactiveHint: t('superAdminTour.interactive.typeOrgName'),
      getValidationError: () => {
        const el = document.querySelector<HTMLInputElement>(
          '[data-testid="create-org-name-input"]'
        );
        const value = el?.value.trim() ?? '';
        if (!value) return t('superAdminTour.interactive.orgNameRequired');
        if (value.length < 3)
          return t('superAdminTour.interactive.orgNameTooShort');
        return null;
      },
    },
    2: {
      interactiveHint: t('superAdminTour.interactive.pickOrgAdmin'),
      // Same idea: inviting a new admin by email with no email leaves the
      // real Create button disabled.
      getValidationError: () =>
        disabledButtonError(
          'create-org-submit-button',
          t('superAdminTour.interactive.adminRequired')
        ),
    },
  },
});

export const SUPER_ADMIN_TOUR: RoleTour = {
  role: 'super_admin',
  groups: ['dashboard', 'accounts', 'organizations'],
  paths: {
    dashboard: '/home/dashboard',
    accounts: '/accounts',
    organizations: '/organizations',
  },
  // Login lands on /home, which shows the same dashboard, so the tour has to
  // recognise it too or it would only start after a click on Home.
  aliasPaths: { '/home': 'dashboard' },
  version: TOUR_VERSION,
  // These keys were the super admin tour's own before tours were made per
  // role. They stay as they are, so nobody who has seen the tour is offered it
  // again.
  storageKeys: {
    seen: 'superAdminTourSeenVersion',
    resume: 'superAdminTourResume',
    skipCallout: 'superAdminTourSkipCalloutSeen',
    entry: 'superAdminTourEntrySeen',
  },
  stepTitleKeys: SUPER_ADMIN_STEP_TITLE_KEYS,
  buildSteps,
  taskOrder: TASK_ORDER,
  interactiveStepData,
  hasAssistant: true,
  suggestions: [
    { labelKey: 'inviteUser', question: 'How do I invite a user?' },
    { labelKey: 'createOrg', question: 'How do I create an organization?' },
    {
      labelKey: 'filterAccounts',
      question: 'How do I filter the accounts list?',
    },
    { labelKey: 'orgMap', question: 'How do I see organizations on a map?' },
  ],
  guide: {
    fullTourDescriptionKey: 'tourGuide.fullTourDescription',
    thisPageUnavailableKey: 'tourGuide.thisPageUnavailable',
  },
  completion: {
    titleKey: 'superAdminTour.completion.title',
    subtitleKey: 'superAdminTour.completion.subtitle',
    doneKey: 'superAdminTour.completion.done',
    recap: [
      {
        icon: LayoutDashboard,
        labelKey: 'superAdminTour.completion.recapDashboard',
      },
      { icon: Users, labelKey: 'superAdminTour.completion.recapAccounts' },
      {
        icon: Building2,
        labelKey: 'superAdminTour.completion.recapOrganizations',
      },
    ],
    action: {
      icon: UserPlus,
      labelKey: 'superAdminTour.completion.inviteFirstUser',
      href: '/accounts?openInvite=1',
    },
  },
};
