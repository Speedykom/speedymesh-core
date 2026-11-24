import type { Step } from 'react-joyride';
import {
  Activity,
  LayoutDashboard,
  Languages,
  Mail,
  MessageSquare,
  Plus,
  SlidersHorizontal,
  Table2,
  TrendingUp,
  UserPlus,
  Users,
  UsersRound,
} from 'lucide-react';
import { EMAIL_RE } from '@/common/components/SuperAdmin/shared/types';
import { disabledButtonError } from './tourSteps';
import type { RoleTour, WithPageState } from './tourRoles';

// The organization admin's guided tour: three pages (dashboard, accounts,
// teams) and what they do first in their organization, which is looking at
// it, inviting team admins and setting up teams. The tour engine
// (GuidedTour.tsx) only reads this definition (see tourRoles.ts).
//
// The accounts page and the invite form are the ones the super admin uses
// too, but an organization admin invites team admins, so the form has a team
// selector instead of an organization selector, and the steps follow the
// real form's field order.

const TOUR_VERSION = 1;

/** The translation key of each tour step's title, in the order of the steps in
 * its group. */
export const ORG_ADMIN_STEP_TITLE_KEYS: RoleTour['stepTitleKeys'] = {
  dashboard: [
    'orgAdminTour.kpis.title',
    'orgAdminTour.growthChart.title',
    'orgAdminTour.recentActivity.title',
    'orgAdminTour.accounts.title',
  ],
  accounts: [
    'orgAdminTour.inviteUser.title',
    'orgAdminTour.inviteEmail.title',
    'orgAdminTour.inviteMessage.title',
    'orgAdminTour.inviteLanguage.title',
    'orgAdminTour.inviteTeamSelector.title',
    'orgAdminTour.inviteSend.title',
    'orgAdminTour.accountsTable.title',
    'orgAdminTour.accountsFilters.title',
    'orgAdminTour.pendingInvitations.title',
    'orgAdminTour.pendingInvitationsTable.title',
    'orgAdminTour.teams.title',
  ],
  teams: [
    'orgAdminTour.createTeam.title',
    'orgAdminTour.createTeamName.title',
    'orgAdminTour.createTeamAdminSelector.title',
    'orgAdminTour.createTeamSubmit.title',
    'orgAdminTour.teamsTable.title',
    'orgAdminTour.teamsFilters.title',
  ],
};

const buildSteps = (
  t: Parameters<RoleTour['buildSteps']>[0],
  withPageState: WithPageState
): ReturnType<RoleTour['buildSteps']> =>
  ({
    dashboard: [
      {
        target: '[data-testid="home-kpi-cards"]',
        title: t('orgAdminTour.kpis.title'),
        content: t('orgAdminTour.kpis.content'),
        placement: 'bottom',
        skipBeacon: true,
        data: { icon: LayoutDashboard },
      },
      {
        target: '[data-testid="home-growth-chart"]',
        title: t('orgAdminTour.growthChart.title'),
        content: t('orgAdminTour.growthChart.content'),
        placement: 'top',
        skipBeacon: true,
        data: { icon: TrendingUp },
      },
      {
        target: '[data-testid="home-recent-activity"]',
        title: t('orgAdminTour.recentActivity.title'),
        content: t('orgAdminTour.recentActivity.content'),
        placement: 'top',
        skipBeacon: true,
        data: { icon: Activity },
      },
      {
        target: '[data-testid="nav-accounts"]',
        title: t('orgAdminTour.accounts.title'),
        content: t('orgAdminTour.accounts.content'),
        placement: 'right',
        skipBeacon: true,
        data: { icon: Users },
      },
    ],
    accounts: [
      {
        target: '[data-testid="invite-user-button"]',
        title: t('orgAdminTour.inviteUser.title'),
        content: t('orgAdminTour.inviteUser.content'),
        placement: 'bottom',
        skipBeacon: true,
        data: { icon: UserPlus },
        before: withPageState({}),
      },
      {
        target: '[data-testid="invite-email-input"]',
        title: t('orgAdminTour.inviteEmail.title'),
        content: t('orgAdminTour.inviteEmail.content'),
        placement: 'right',
        skipBeacon: true,
        data: { icon: Mail },
        before: withPageState({ modal: 'invite-user' }),
      },
      {
        target: '[data-testid="invite-message-input"]',
        title: t('orgAdminTour.inviteMessage.title'),
        content: t('orgAdminTour.inviteMessage.content'),
        placement: 'right',
        skipBeacon: true,
        data: { icon: MessageSquare },
        before: withPageState({ modal: 'invite-user' }),
      },
      {
        target: '[data-testid="invite-language-toggle"]',
        title: t('orgAdminTour.inviteLanguage.title'),
        content: t('orgAdminTour.inviteLanguage.content'),
        placement: 'right',
        skipBeacon: true,
        data: { icon: Languages },
        before: withPageState({ modal: 'invite-user' }),
      },
      {
        target: '[data-testid="invite-team-selector"]',
        title: t('orgAdminTour.inviteTeamSelector.title'),
        content: t('orgAdminTour.inviteTeamSelector.content'),
        placement: 'right',
        skipBeacon: true,
        data: { icon: UsersRound },
        before: withPageState({ modal: 'invite-user' }),
      },
      {
        target: '[data-testid="invite-send-button"]',
        title: t('orgAdminTour.inviteSend.title'),
        content: t('orgAdminTour.inviteSend.content'),
        placement: 'top',
        skipBeacon: true,
        data: { icon: UserPlus },
        before: withPageState({ modal: 'invite-user' }),
      },
      {
        target: '[data-testid="accounts-table"]',
        title: t('orgAdminTour.accountsTable.title'),
        content: t('orgAdminTour.accountsTable.content'),
        placement: 'top',
        skipBeacon: true,
        data: { icon: Table2 },
        before: withPageState({ tab: 'allUsers' }),
      },
      {
        target: '[data-testid="accounts-filter"]',
        title: t('orgAdminTour.accountsFilters.title'),
        content: t('orgAdminTour.accountsFilters.content'),
        placement: 'bottom',
        skipBeacon: true,
        data: { icon: SlidersHorizontal },
        before: withPageState({ tab: 'allUsers', filterOpen: true }),
      },
      {
        target: '[data-testid="tab-pendingInvitations"]',
        title: t('orgAdminTour.pendingInvitations.title'),
        content: t('orgAdminTour.pendingInvitations.content'),
        placement: 'bottom',
        skipBeacon: true,
        data: { icon: Mail },
        before: withPageState({ tab: 'pendingInvitations' }),
      },
      {
        target: '[data-testid="accounts-table"]',
        title: t('orgAdminTour.pendingInvitationsTable.title'),
        content: t('orgAdminTour.pendingInvitationsTable.content'),
        placement: 'top',
        skipBeacon: true,
        data: { icon: Mail },
        before: withPageState({ tab: 'pendingInvitations' }),
      },
      {
        target: '[data-testid="nav-organizations-teams"]',
        title: t('orgAdminTour.teams.title'),
        content: t('orgAdminTour.teams.content'),
        placement: 'right',
        skipBeacon: true,
        data: { icon: UsersRound },
        before: withPageState({ tab: 'allUsers' }),
      },
    ],
    teams: [
      {
        target: '[data-testid="create-team-button"]',
        title: t('orgAdminTour.createTeam.title'),
        content: t('orgAdminTour.createTeam.content'),
        placement: 'bottom',
        skipBeacon: true,
        data: { icon: Plus },
        before: withPageState({}),
      },
      {
        target: '[data-testid="team-name-input"]',
        title: t('orgAdminTour.createTeamName.title'),
        content: t('orgAdminTour.createTeamName.content'),
        placement: 'right',
        skipBeacon: true,
        data: { icon: UsersRound },
        before: withPageState({ modal: 'create-team' }),
      },
      {
        target: '[data-testid="team-admin-selector"]',
        title: t('orgAdminTour.createTeamAdminSelector.title'),
        content: t('orgAdminTour.createTeamAdminSelector.content'),
        placement: 'right',
        skipBeacon: true,
        data: { icon: UserPlus },
        before: withPageState({ modal: 'create-team' }),
      },
      {
        target: '[data-testid="create-team-submit-button"]',
        title: t('orgAdminTour.createTeamSubmit.title'),
        content: t('orgAdminTour.createTeamSubmit.content'),
        placement: 'top',
        skipBeacon: true,
        data: { icon: Plus },
        before: withPageState({ modal: 'create-team' }),
      },
      {
        target: '[data-testid="teams-table"]',
        title: t('orgAdminTour.teamsTable.title'),
        content: t('orgAdminTour.teamsTable.content'),
        placement: 'top',
        skipBeacon: true,
        data: { icon: Table2 },
        before: withPageState({}),
      },
      {
        target: '[data-testid="teams-filter"]',
        title: t('orgAdminTour.teamsFilters.title'),
        content: t('orgAdminTour.teamsFilters.content'),
        placement: 'bottom',
        skipBeacon: true,
        data: { icon: SlidersHorizontal },
        before: withPageState({ filterOpen: true }),
      },
    ],
  }) as Record<'dashboard' | 'accounts' | 'teams', Step[]>;

// Extra tooltip metadata shown only during the assistant's interactive
// walkthrough (never during the look-only tour, where the targets are not
// editable): a short hint, and a check against the real field so a blank or
// invalid answer can't be clicked past. Keyed by the step's index within its
// page (matching taskOrder above).
const interactiveStepData = (
  t: Parameters<RoleTour['interactiveStepData']>[0]
): ReturnType<RoleTour['interactiveStepData']> => ({
  invite_user: {
    0: { advanceOnTargetClick: true },
    1: {
      interactiveHint: t('orgAdminTour.interactive.typeEmail'),
      getValidationError: () => {
        const el = document.querySelector<HTMLInputElement>(
          '[data-testid="invite-email-input"]'
        );
        const value = el?.value.trim() ?? '';
        if (!value) return t('orgAdminTour.interactive.emailRequired');
        if (!EMAIL_RE.test(value))
          return t('orgAdminTour.interactive.emailInvalid');
        return null;
      },
    },
    2: { interactiveHint: t('orgAdminTour.interactive.typeMessage') },
    3: { interactiveHint: t('orgAdminTour.interactive.pickLanguage') },
    // The team is optional, so there is nothing to check here.
    4: { interactiveHint: t('orgAdminTour.interactive.pickTeam') },
  },
  create_team: {
    0: { advanceOnTargetClick: true },
    1: {
      interactiveHint: t('orgAdminTour.interactive.typeTeamName'),
      getValidationError: () => {
        const el = document.querySelector<HTMLInputElement>(
          '[data-testid="team-name-input"]'
        );
        const value = el?.value.trim() ?? '';
        if (!value) return t('orgAdminTour.interactive.teamNameRequired');
        if (value.length < 3)
          return t('orgAdminTour.interactive.teamNameTooShort');
        return null;
      },
    },
    2: {
      interactiveHint: t('orgAdminTour.interactive.pickTeamAdmin'),
      // Ask the real Create button: it stays disabled until an admin is
      // chosen, so the tour cannot reach the last step with a button that
      // cannot be clicked.
      getValidationError: () =>
        disabledButtonError(
          'create-team-submit-button',
          t('orgAdminTour.interactive.adminRequired')
        ),
    },
  },
});

export const ORG_ADMIN_TOUR: RoleTour = {
  role: 'organization_admin',
  groups: ['dashboard', 'accounts', 'teams'],
  paths: {
    dashboard: '/home/dashboard',
    accounts: '/accounts',
    teams: '/organizations/teams',
  },
  // Login lands on /home, which shows the same dashboard.
  aliasPaths: { '/home': 'dashboard' },
  version: TOUR_VERSION,
  storageKeys: {
    seen: 'orgAdminTourSeenVersion',
    resume: 'orgAdminTourResume',
    skipCallout: 'orgAdminTourSkipCalloutSeen',
    entry: 'orgAdminTourEntrySeen',
  },
  stepTitleKeys: ORG_ADMIN_STEP_TITLE_KEYS,
  buildSteps,
  // The steps of a task are in the order of the real form's fields, so they
  // are also the order of the look-only tour: nothing to reorder.
  // Keep in sync with the `task` tag on the backend's ORG_ADMIN_TOUR_STEPS
  // (backend/tour_assistant/views.py).
  taskOrder: {
    invite_user: { group: 'accounts', indices: [0, 1, 2, 3, 4, 5] },
    create_team: { group: 'teams', indices: [0, 1, 2, 3] },
  },
  interactiveStepData,
  hasAssistant: true,
  suggestions: [
    { labelKey: 'inviteTeamAdmin', question: 'How do I invite a team admin?' },
    { labelKey: 'createTeam', question: 'How do I create a team?' },
    {
      labelKey: 'filterAccounts',
      question: 'How do I filter the accounts list?',
    },
    {
      labelKey: 'trackInvitations',
      question: 'How do I track pending invitations?',
    },
  ],
  guide: {
    fullTourDescriptionKey: 'orgAdminTour.guide.fullTourDescription',
    thisPageUnavailableKey: 'orgAdminTour.guide.thisPageUnavailable',
  },
  completion: {
    titleKey: 'orgAdminTour.completion.title',
    subtitleKey: 'orgAdminTour.completion.subtitle',
    doneKey: 'orgAdminTour.completion.done',
    recap: [
      {
        icon: LayoutDashboard,
        labelKey: 'orgAdminTour.completion.recapDashboard',
      },
      { icon: Users, labelKey: 'orgAdminTour.completion.recapAccounts' },
      { icon: UsersRound, labelKey: 'orgAdminTour.completion.recapTeams' },
    ],
    action: {
      icon: UserPlus,
      labelKey: 'orgAdminTour.completion.inviteFirstAdmin',
      href: '/accounts?openInvite=1',
    },
  },
};
