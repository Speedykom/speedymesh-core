import {
  Activity,
  BarChart3,
  Compass,
  Database,
  FileText,
  History,
  Inbox,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  Library,
  Lock,
  Search,
  Send,
  SlidersHorizontal,
  Sparkles,
  Star,
  TrendingUp,
  Workflow,
} from 'lucide-react';
import {
  CREATE_TASKS,
  createTaskCards,
  dataWorkPages,
  dataWorkTitleKeys,
  tourSteps,
} from './dataWorkTour';
import type { RoleTour, WithPageState } from './tourRoles';

// The standard user's guided tour (SPEED-2152). Standard users are most of the
// people on the platform and often the newest to it, so the tour goes through
// everything they can open, in plain words: their dashboard, Discover, the data
// work (pipelines, contracts, data products, the catalogue, see dataWorkTour),
// asking for access and answering requests, charts and dashboards, and the
// audit trail. Dataspace is left out for now. The tour engine
// (GuidedTour.tsx) only reads this definition (see tourRoles.ts).
//
// The last step of each page but the last points at the sidebar link of the
// next page, the same hand-off the other tours use.

const TOUR_VERSION = 1;
const NS = 'standardUserTour';
const key = (name: string) => `${NS}.${name}.title`;
const SHARED_TITLES = dataWorkTitleKeys(NS);

/** The translation key of each tour step's title, in the order of the steps in
 * its group. */
export const STANDARD_USER_STEP_TITLE_KEYS: RoleTour['stepTitleKeys'] = {
  dashboard: [
    key('kpis'),
    key('activityChart'),
    key('accessOverview'),
    key('suggestions'),
    key('discover'),
  ],
  discover: [key('discoverTypes'), key('discoverResults'), key('pipelines')],
  pipelines: [...SHARED_TITLES.pipelines, key('dataContracts')],
  dataContracts: [...SHARED_TITLES.dataContracts, key('dataProducts')],
  dataProducts: [...SHARED_TITLES.dataProducts, key('catalog')],
  catalog: [
    ...SHARED_TITLES.catalog,
    key('requestAccessButton'),
    key('requestAccess'),
    key('accessRequests'),
  ],
  accessRequests: [
    key('requestsStats'),
    key('requestsReceived'),
    key('requestsSent'),
    key('requestsFilters'),
    key('charts'),
  ],
  charts: [
    key('createChart'),
    key('chartsSearch'),
    key('chartsFilters'),
    key('chartsList'),
    key('dashboards'),
  ],
  dashboards: [
    key('createDashboard'),
    key('dashboardsFilters'),
    key('dashboardsList'),
    key('auditTrail'),
  ],
  auditTrail: [key('auditSearch'), key('auditTable')],
};

const buildSteps = (
  t: Parameters<RoleTour['buildSteps']>[0],
  withPageState: WithPageState
): ReturnType<RoleTour['buildSteps']> => {
  const { step, windowSteps } = tourSteps(NS, t, withPageState);
  const shared = dataWorkPages(NS, t, withPageState);
  // Nothing open: no form, no filter panel, the page's first tab.
  const plain = withPageState({});
  const filtersOpen = withPageState({ filterOpen: true });
  return {
    dashboard: [
      step('kpis', 'home-kpi-cards', LayoutDashboard, 'bottom'),
      step('activityChart', 'home-growth-chart', TrendingUp, 'top'),
      step('accessOverview', 'user-access-overview', KeyRound, 'left'),
      step('suggestions', 'user-catalog-suggestions', Sparkles, 'top'),
      step('discover', 'nav-discover', Compass, 'right'),
    ],
    discover: [
      step('discoverTypes', 'discover-types', LayoutGrid, 'bottom', plain),
      step('discoverResults', 'discover-results', Search, 'top', plain),
      step('pipelines', 'nav-pipelines', Workflow, 'right', plain),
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
    catalog: [
      ...shared.catalog,
      step('requestAccessButton', 'catalog-request-access', Lock, 'top', plain),
      // The look-only tour opens the request window on the first product
      // listed (see the catalogue page). While the guide walks someone through
      // it, they opened it with the real button, and only the purpose can be
      // used before the window's own send button.
      ...windowSteps('request-access-modal', 'request-access', [
        [
          'requestAccess',
          KeyRound,
          [['requestPurpose', 'request-access-purpose-field']],
        ],
      ]),
      step('accessRequests', 'nav-access-requests', Inbox, 'right', plain),
    ],
    accessRequests: [
      step('requestsStats', 'access-requests-stats', Activity, 'bottom', plain),
      step(
        'requestsReceived',
        'access-requests-list',
        Inbox,
        'top',
        withPageState({ tab: 'received' })
      ),
      step(
        'requestsSent',
        'access-requests-list',
        Send,
        'top',
        withPageState({ tab: 'sent' })
      ),
      step(
        'requestsFilters',
        'access-requests-filter',
        SlidersHorizontal,
        'left',
        filtersOpen
      ),
      step('charts', 'nav-charts', BarChart3, 'right', plain),
    ],
    charts: [
      step('createChart', 'create-chart-button', BarChart3, 'bottom', plain),
      step('chartsSearch', 'charts-search', Search, 'bottom', plain),
      step(
        'chartsFilters',
        'charts-filter',
        SlidersHorizontal,
        'left',
        filtersOpen
      ),
      step('chartsList', 'charts-list', LayoutGrid, 'top', plain),
      step('dashboards', 'nav-dashboards', LayoutDashboard, 'right', plain),
    ],
    dashboards: [
      step(
        'createDashboard',
        'create-dashboard-button',
        LayoutDashboard,
        'bottom',
        plain
      ),
      step(
        'dashboardsFilters',
        'dashboards-filter',
        SlidersHorizontal,
        'left',
        filtersOpen
      ),
      step('dashboardsList', 'dashboards-list', Star, 'top', plain),
      step('auditTrail', 'nav-audit-trail', History, 'right', plain),
    ],
    auditTrail: [
      step('auditSearch', 'audit-trail-search', Search, 'bottom', plain),
      step('auditTable', 'audit-trail-events', History, 'top', plain),
    ],
  };
};

export const STANDARD_USER_TOUR: RoleTour = {
  role: 'standard_user',
  groups: [
    'dashboard',
    'discover',
    'pipelines',
    'dataContracts',
    'dataProducts',
    'catalog',
    'accessRequests',
    'charts',
    'dashboards',
    'auditTrail',
  ],
  paths: {
    dashboard: '/home/dashboard',
    discover: '/discover',
    pipelines: '/pipelines',
    dataContracts: '/data-contracts',
    dataProducts: '/data-products',
    catalog: '/data-catalog',
    accessRequests: '/access-requests',
    charts: '/charts',
    dashboards: '/dashboards',
    auditTrail: '/audit-trail',
  },
  // Login lands on /home, which shows the same dashboard where the home page is
  // the dashboard (see aliasHolds in tourRoles.ts).
  aliasPaths: { '/home': 'dashboard' },
  version: TOUR_VERSION,
  storageKeys: {
    seen: 'standardUserTourSeenVersion',
    resume: 'standardUserTourResume',
    skipCallout: 'standardUserTourSkipCalloutSeen',
    entry: 'standardUserTourEntrySeen',
  },
  stepTitleKeys: STANDARD_USER_STEP_TITLE_KEYS,
  buildSteps,
  // The guide walks a standard user through asking for access and through the
  // create windows while they fill them in (SPEED-2153). Keep in sync with the
  // `task` tag on the backend's STANDARD_USER_TOUR_STEPS
  // (backend/tour_assistant/views.py).
  taskOrder: {
    ...CREATE_TASKS,
    request_access: { group: 'catalog', indices: [3, 4], window: true },
  },
  interactiveStepData: (t) => ({
    ...createTaskCards(NS, t),
    request_access: {
      3: {
        advanceOnTargetClick: true,
        interactiveHint: t(`${NS}.interactive.clickToRequest`),
      },
    },
  }),
  hasAssistant: true,
  suggestions: [
    {
      labelKey: 'requestAccessToProduct',
      question: 'How do I get access to a data product?',
    },
    { labelKey: 'createPipeline', question: 'How do I create a pipeline?' },
    {
      labelKey: 'createDataProduct',
      question: 'How do I create a data product?',
    },
    { labelKey: 'followRequests', question: 'How do I follow my requests?' },
  ],
  guide: {
    fullTourDescriptionKey: `${NS}.guide.fullTourDescription`,
    thisPageUnavailableKey: `${NS}.guide.thisPageUnavailable`,
  },
  completion: {
    titleKey: `${NS}.completion.title`,
    subtitleKey: `${NS}.completion.subtitle`,
    doneKey: `${NS}.completion.done`,
    recap: [
      { icon: LayoutDashboard, labelKey: `${NS}.completion.recapDashboard` },
      { icon: Compass, labelKey: `${NS}.completion.recapDiscover` },
      { icon: Workflow, labelKey: `${NS}.completion.recapPipelines` },
      { icon: FileText, labelKey: `${NS}.completion.recapContracts` },
      { icon: Database, labelKey: `${NS}.completion.recapProducts` },
      { icon: Library, labelKey: `${NS}.completion.recapCatalog` },
      { icon: Inbox, labelKey: `${NS}.completion.recapRequests` },
      { icon: BarChart3, labelKey: `${NS}.completion.recapCharts` },
      { icon: LayoutDashboard, labelKey: `${NS}.completion.recapDashboards` },
      { icon: History, labelKey: `${NS}.completion.recapAudit` },
    ],
    action: {
      icon: Library,
      labelKey: `${NS}.completion.findData`,
      href: '/data-catalog',
    },
  },
};
