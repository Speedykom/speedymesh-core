import type { Step } from 'react-joyride';
import {
  Activity,
  AlertTriangle,
  Database,
  FileCode,
  FileText,
  Inbox,
  Languages,
  LayoutDashboard,
  LayoutGrid,
  Library,
  Mail,
  MessageSquare,
  Plug,
  Search,
  SlidersHorizontal,
  Table2,
  TrendingUp,
  UserPlus,
  Users,
  Workflow,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { EMAIL_RE } from '@/common/components/SuperAdmin/shared/types';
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
  pipelines: [
    'teamAdminTour.createPipeline.title',
    'teamAdminTour.uploadPipeline.title',
    'teamAdminTour.pipelinesFilters.title',
    'teamAdminTour.pipelinesList.title',
    'teamAdminTour.dataSources.title',
    'teamAdminTour.dataContracts.title',
  ],
  dataContracts: [
    'teamAdminTour.createContract.title',
    'teamAdminTour.contractsTabs.title',
    'teamAdminTour.contractsFilters.title',
    'teamAdminTour.contractsList.title',
    'teamAdminTour.dataProducts.title',
  ],
  dataProducts: [
    'teamAdminTour.createProduct.title',
    'teamAdminTour.createLightweightProduct.title',
    'teamAdminTour.productsTabs.title',
    'teamAdminTour.productsFilters.title',
    'teamAdminTour.productsList.title',
    'teamAdminTour.catalog.title',
  ],
  catalog: [
    'teamAdminTour.catalogSearch.title',
    'teamAdminTour.catalogFilters.title',
    'teamAdminTour.catalogResults.title',
  ],
};

/** One step: its target, its texts under `teamAdminTour.<key>`, its icon and
 * where its card sits. */
// A filter step opens the panel under the Filters button, so its card sits to
// the left of the button and the options stay in view.
const step = (
  t: Parameters<RoleTour['buildSteps']>[0],
  key: string,
  target: string,
  icon: LucideIcon,
  placement: Step['placement'],
  before?: Step['before']
): Step => ({
  target: `[data-testid="${target}"]`,
  title: t(`teamAdminTour.${key}.title`),
  content: t(`teamAdminTour.${key}.content`),
  placement,
  skipBeacon: true,
  data: { icon },
  ...(before ? { before } : {}),
});

const buildSteps = (
  t: Parameters<RoleTour['buildSteps']>[0],
  withPageState: WithPageState
): ReturnType<RoleTour['buildSteps']> => {
  // Nothing open: no form, no filter panel, the page's first tab.
  const plain = withPageState({});
  const filtersOpen = withPageState({ filterOpen: true });
  // The pipelines page has a Data sources tab; these steps need the Pipelines tab.
  const pipelinesTab = withPageState({ tab: 'pipelines' });
  const inviteOpen = withPageState({ modal: 'invite-user' });
  return {
    dashboard: [
      step(t, 'kpis', 'home-kpi-cards', LayoutDashboard, 'bottom'),
      step(t, 'growthChart', 'home-growth-chart', TrendingUp, 'top'),
      step(t, 'quickStats', 'team-quick-stats', AlertTriangle, 'left'),
      step(t, 'inboundRequests', 'team-inbound-requests', Inbox, 'top'),
      step(t, 'recentActivity', 'home-recent-activity', Activity, 'top'),
      step(t, 'accounts', 'nav-accounts', Users, 'right'),
    ],
    accounts: [
      step(t, 'inviteUser', 'invite-user-button', UserPlus, 'bottom', plain),
      step(t, 'inviteEmail', 'invite-email-input', Mail, 'right', inviteOpen),
      step(
        t,
        'inviteMessage',
        'invite-message-input',
        MessageSquare,
        'right',
        inviteOpen
      ),
      step(
        t,
        'inviteLanguage',
        'invite-language-toggle',
        Languages,
        'right',
        inviteOpen
      ),
      step(t, 'inviteSend', 'invite-send-button', UserPlus, 'top', inviteOpen),
      step(
        t,
        'accountsTable',
        'accounts-table',
        Table2,
        'top',
        withPageState({ tab: 'allUsers' })
      ),
      step(
        t,
        'accountsFilters',
        'accounts-filter',
        SlidersHorizontal,
        'left',
        withPageState({ tab: 'allUsers', filterOpen: true })
      ),
      step(
        t,
        'pendingInvitations',
        'tab-pendingInvitations',
        Mail,
        'bottom',
        withPageState({ tab: 'pendingInvitations' })
      ),
      step(
        t,
        'pendingInvitationsTable',
        'accounts-table',
        Mail,
        'top',
        withPageState({ tab: 'pendingInvitations' })
      ),
      step(
        t,
        'pipelines',
        'nav-pipelines',
        Workflow,
        'right',
        withPageState({ tab: 'allUsers' })
      ),
    ],
    pipelines: [
      step(
        t,
        'createPipeline',
        'create-pipeline-button',
        Workflow,
        'bottom',
        pipelinesTab
      ),
      step(
        t,
        'uploadPipeline',
        'upload-pipeline-button',
        FileCode,
        'bottom',
        pipelinesTab
      ),
      step(
        t,
        'pipelinesFilters',
        'pipelines-filter',
        SlidersHorizontal,
        'left',
        withPageState({ tab: 'pipelines', filterOpen: true })
      ),
      step(
        t,
        'pipelinesList',
        'pipelines-list',
        LayoutGrid,
        'top',
        pipelinesTab
      ),
      step(t, 'dataSources', 'tab-connections', Plug, 'bottom', plain),
      step(t, 'dataContracts', 'nav-data-contracts', FileText, 'right', plain),
    ],
    dataContracts: [
      step(t, 'createContract', 'dc-add-button', FileText, 'bottom', plain),
      step(t, 'contractsTabs', 'tab-team', Users, 'bottom', plain),
      step(
        t,
        'contractsFilters',
        'contracts-filter',
        SlidersHorizontal,
        'left',
        filtersOpen
      ),
      step(t, 'contractsList', 'contracts-list', LayoutGrid, 'top', plain),
      step(t, 'dataProducts', 'nav-data-products', Database, 'right', plain),
    ],
    dataProducts: [
      step(t, 'createProduct', 'dp-open-add', Database, 'bottom', plain),
      step(
        t,
        'createLightweightProduct',
        'lightweight-open-button',
        Zap,
        'bottom',
        plain
      ),
      step(t, 'productsTabs', 'tab-2', Users, 'bottom', plain),
      step(
        t,
        'productsFilters',
        'data-products-filter',
        SlidersHorizontal,
        'left',
        filtersOpen
      ),
      step(t, 'productsList', 'data-products-list', LayoutGrid, 'top', plain),
      step(t, 'catalog', 'nav-data-catalog', Library, 'right', plain),
    ],
    catalog: [
      step(t, 'catalogSearch', 'catalog-search', Search, 'bottom', plain),
      step(
        t,
        'catalogFilters',
        'catalog-filter',
        SlidersHorizontal,
        'left',
        filtersOpen
      ),
      step(t, 'catalogResults', 'catalog-results', LayoutGrid, 'top', plain),
    ],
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
  // Creating a pipeline, a contract or a product opens a long form of its own:
  // the assistant makes the real button clickable, and the click opens the
  // form and ends the walkthrough there.
  ...Object.fromEntries(
    (
      ['create_pipeline', 'create_contract', 'create_data_product'] as const
    ).map((task) => [
      task,
      {
        0: {
          advanceOnTargetClick: true,
          interactiveHint: t('teamAdminTour.interactive.clickToOpen'),
        },
      },
    ])
  ),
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
  // member, in the order of the real form's fields. Creating a pipeline, a
  // contract or a product opens a long form of its own, so for those it only
  // hands them the real button.
  // Keep in sync with the `task` tag on the backend's TEAM_ADMIN_TOUR_STEPS
  // (backend/tour_assistant/views.py).
  taskOrder: {
    invite_user: { group: 'accounts', indices: [0, 1, 2, 3, 4] },
    create_pipeline: { group: 'pipelines', indices: [0] },
    create_contract: { group: 'dataContracts', indices: [0] },
    create_data_product: { group: 'dataProducts', indices: [0] },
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
