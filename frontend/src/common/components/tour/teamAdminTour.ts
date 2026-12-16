import {
  Activity,
  AlertTriangle,
  Database,
  FileText,
  Inbox,
  Languages,
  LayoutDashboard,
  Library,
  Mail,
  MessageSquare,
  SlidersHorizontal,
  Table2,
  TrendingUp,
  UserPlus,
  Users,
  Workflow,
} from 'lucide-react';
import { EMAIL_RE } from '@/common/components/SuperAdmin/shared/types';
import {
  CREATE_TASKS,
  createTaskCards,
  dataWorkPages,
  dataWorkTitleKeys,
  tourSteps,
} from './dataWorkTour';
import type { RoleTour, WithPageState } from './tourRoles';

// The team admin's guided tour (SPEED-2093). A team admin runs a team and does
// the data work too, so the tour follows what they do: look at the team's
// dashboard, invite the people of the team, bring data in with pipelines,
// describe it with contracts, publish it as data products, and find what
// others share in the catalogue. Dataspace is left out for now.
// The tour engine (GuidedTour.tsx) only reads this definition (see
// tourRoles.ts).
//
// The last step of each page but the last points at the sidebar link of the
// next page, the same hand-off the other tours use.

const TOUR_VERSION = 1;

/** The translation key of each tour step's title, in the order of the steps in
 * its group. */
const SHARED_TITLES = dataWorkTitleKeys('teamAdminTour');

export const TEAM_ADMIN_STEP_TITLE_KEYS: RoleTour['stepTitleKeys'] = {
  dashboard: [
    'teamAdminTour.kpis.title',
    'teamAdminTour.growthChart.title',
    'teamAdminTour.quickStats.title',
    'teamAdminTour.inboundRequests.title',
    'teamAdminTour.recentActivity.title',
    'teamAdminTour.accounts.title',
  ],
  accounts: [
    'teamAdminTour.inviteUser.title',
    'teamAdminTour.inviteEmail.title',
    'teamAdminTour.inviteMessage.title',
    'teamAdminTour.inviteLanguage.title',
    'teamAdminTour.inviteSend.title',
    'teamAdminTour.accountsTable.title',
    'teamAdminTour.accountsFilters.title',
    'teamAdminTour.pendingInvitations.title',
    'teamAdminTour.pendingInvitationsTable.title',
    'teamAdminTour.pipelines.title',
  ],
  pipelines: [...SHARED_TITLES.pipelines, 'teamAdminTour.dataContracts.title'],
  dataContracts: [
    ...SHARED_TITLES.dataContracts,
    'teamAdminTour.dataProducts.title',
  ],
  dataProducts: [...SHARED_TITLES.dataProducts, 'teamAdminTour.catalog.title'],
  catalog: SHARED_TITLES.catalog,
};

const buildSteps = (
  t: Parameters<RoleTour['buildSteps']>[0],
  withPageState: WithPageState
): ReturnType<RoleTour['buildSteps']> => {
  const { step } = tourSteps('teamAdminTour', t, withPageState);
  const shared = dataWorkPages('teamAdminTour', t, withPageState);
  // Nothing open: no form, no filter panel, the page's first tab.
  const plain = withPageState({});
  const inviteOpen = withPageState({ modal: 'invite-user' });
  return {
    dashboard: [
      step('kpis', 'home-kpi-cards', LayoutDashboard, 'bottom'),
      step('growthChart', 'home-growth-chart', TrendingUp, 'top'),
      step('quickStats', 'team-quick-stats', AlertTriangle, 'left'),
      step('inboundRequests', 'team-inbound-requests', Inbox, 'top'),
      step('recentActivity', 'home-recent-activity', Activity, 'top'),
      step('accounts', 'nav-accounts', Users, 'right'),
    ],
    accounts: [
      step('inviteUser', 'invite-user-button', UserPlus, 'bottom', plain),
      step('inviteEmail', 'invite-email-input', Mail, 'right', inviteOpen),
      step(
        'inviteMessage',
        'invite-message-input',
        MessageSquare,
        'right',
        inviteOpen
      ),
      step(
        'inviteLanguage',
        'invite-language-toggle',
        Languages,
        'right',
        inviteOpen
      ),
      step('inviteSend', 'invite-send-button', UserPlus, 'top', inviteOpen),
      step(
        'accountsTable',
        'accounts-table',
        Table2,
        'top',
        withPageState({ tab: 'allUsers' })
      ),
      step(
        'accountsFilters',
        'accounts-filter',
        SlidersHorizontal,
        'left',
        withPageState({ tab: 'allUsers', filterOpen: true })
      ),
      step(
        'pendingInvitations',
        'tab-pendingInvitations',
        Mail,
        'bottom',
        withPageState({ tab: 'pendingInvitations' })
      ),
      step(
        'pendingInvitationsTable',
        'accounts-table',
        Mail,
        'top',
        withPageState({ tab: 'pendingInvitations' })
      ),
      step(
        'pipelines',
        'nav-pipelines',
        Workflow,
        'right',
        withPageState({ tab: 'allUsers' })
      ),
    ],
    pipelines: [
      ...shared.pipelines,
      step('dataContracts', 'nav-data-contracts', FileText, 'right', plain),
    ],
    dataContracts: [
      ...shared.dataContracts,
      step('dataProducts', 'nav-data-products', Database, 'right', plain),
    ],
    dataProducts: [
      ...shared.dataProducts,
      step('catalog', 'nav-data-catalog', Library, 'right', plain),
    ],
    catalog: shared.catalog,
  };
};

// Extra help shown only while the assistant walks someone through inviting a
// member in the real form (never during the look-only tour): a short hint, and
// a check against the real field so a blank or wrong email can't be clicked
// past. Keyed by the step's index on the accounts page (see taskOrder below).
// The last step is the real Send button, so it needs neither.
const interactiveStepData = (
  t: Parameters<RoleTour['interactiveStepData']>[0]
): ReturnType<RoleTour['interactiveStepData']> => ({
  invite_user: {
    0: { advanceOnTargetClick: true },
    1: {
      interactiveHint: t('teamAdminTour.interactive.typeEmail'),
      getValidationError: () => {
        const el = document.querySelector<HTMLInputElement>(
          '[data-testid="invite-email-input"]'
        );
        const value = el?.value.trim() ?? '';
        if (!value) return t('teamAdminTour.interactive.emailRequired');
        if (!EMAIL_RE.test(value))
          return t('teamAdminTour.interactive.emailInvalid');
        return null;
      },
    },
    2: { interactiveHint: t('teamAdminTour.interactive.typeMessage') },
    3: { interactiveHint: t('teamAdminTour.interactive.pickLanguage') },
  },
  // Creating something opens a step-by-step window (SPEED-2095).
  ...createTaskCards('teamAdminTour', t),
});

export const TEAM_ADMIN_TOUR: RoleTour = {
  role: 'team_admin',
  groups: [
    'dashboard',
    'accounts',
    'pipelines',
    'dataContracts',
    'dataProducts',
    'catalog',
  ],
  paths: {
    dashboard: '/home/dashboard',
    accounts: '/accounts',
    pipelines: '/pipelines',
    dataContracts: '/data-contracts',
    dataProducts: '/data-products',
    catalog: '/data-catalog',
  },
  // Login lands on /home, which shows the same dashboard where the home page is
  // the dashboard (see aliasHolds in tourRoles.ts).
  aliasPaths: { '/home': 'dashboard' },
  version: TOUR_VERSION,
  storageKeys: {
    seen: 'teamAdminTourSeenVersion',
    resume: 'teamAdminTourResume',
    skipCallout: 'teamAdminTourSkipCalloutSeen',
    entry: 'teamAdminTourEntrySeen',
  },
  stepTitleKeys: TEAM_ADMIN_STEP_TITLE_KEYS,
  buildSteps,
  // The tour assistant (SPEED-2094) walks a team admin through inviting a
  // member, in the order of the real form's fields, and through the create
  // windows step by step while they fill them in (SPEED-2095).
  // Keep in sync with the `task` tag on the backend's TEAM_ADMIN_TOUR_STEPS
  // (backend/tour_assistant/views.py).
  taskOrder: {
    invite_user: { group: 'accounts', indices: [0, 1, 2, 3, 4] },
    ...CREATE_TASKS,
  },
  interactiveStepData,
  hasAssistant: true,
  suggestions: [
    { labelKey: 'inviteMember', question: 'How do I invite a team member?' },
    { labelKey: 'createContract', question: 'How do I create a contract?' },
    {
      labelKey: 'createDataProduct',
      question: 'How do I create a data product?',
    },
    { labelKey: 'searchCatalog', question: 'How do I search the catalogue?' },
  ],
  guide: {
    fullTourDescriptionKey: 'teamAdminTour.guide.fullTourDescription',
    thisPageUnavailableKey: 'teamAdminTour.guide.thisPageUnavailable',
  },
  completion: {
    titleKey: 'teamAdminTour.completion.title',
    subtitleKey: 'teamAdminTour.completion.subtitle',
    doneKey: 'teamAdminTour.completion.done',
    recap: [
      {
        icon: LayoutDashboard,
        labelKey: 'teamAdminTour.completion.recapDashboard',
      },
      { icon: Users, labelKey: 'teamAdminTour.completion.recapAccounts' },
      { icon: Workflow, labelKey: 'teamAdminTour.completion.recapPipelines' },
      {
        icon: FileText,
        labelKey: 'teamAdminTour.completion.recapContracts',
      },
      { icon: Database, labelKey: 'teamAdminTour.completion.recapProducts' },
      { icon: Library, labelKey: 'teamAdminTour.completion.recapCatalog' },
    ],
    action: {
      icon: UserPlus,
      labelKey: 'teamAdminTour.completion.inviteFirstMember',
      href: '/accounts?openInvite=1',
    },
  },
};
