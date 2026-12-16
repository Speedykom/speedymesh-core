import type { Step } from 'react-joyride';
import {
  CalendarClock,
  CheckCircle2,
  Columns3,
  Database,
  FileCode,
  FileText,
  KeyRound,
  LayoutGrid,
  PenLine,
  Plug,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Table2,
  Users,
  Workflow,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { TourModalRequest } from '@/common/redux/TourSlice';
import type { WindowStepData } from './GuidedTour';
import type { RoleTour, WithPageState } from './tourRoles';

// The data work that team admins and standard users both do, the same way on
// the same screens: bring data in with pipelines and data sources, describe it
// with contracts, publish it as data products, and find what others share in
// the catalogue (SPEED-2093, SPEED-2095, SPEED-2152). Each role's tour uses
// these steps with texts of its own (under its namespace, e.g. `teamAdminTour`)
// and adds its own last step to each page: the hand-off to the next page of its
// tour, which differs from role to role.

type T = Parameters<RoleTour['buildSteps']>[0];

/** A field of a create window step, for the walkthrough: its text key under
 * `<namespace>.fields`, and its test id. */
export type WindowField = [
  field: string,
  testId: string,
  /** `required`: the card does not move on before it is filled in (a step's
   * last field needs no flag: the window's own Next waits for it). `ignore`:
   * boxes in the field that have a card of their own. `also`: what using the
   * field brings up elsewhere in the window, usable too while its card is
   * shown (e.g. the row a new column is typed into). */
  options?: { required?: boolean; ignore?: string; also?: string },
];

/** The step makers of one role's tour, its texts under `ns`. */
export function tourSteps(ns: string, t: T, withPageState: WithPageState) {
  /** One step: its target, its texts under `<ns>.<key>`, its icon and where
   * its card sits. A filter step opens the panel under the Filters button, so
   * its card sits to the left of the button and the options stay in view. */
  const step = (
    key: string,
    target: string,
    icon: LucideIcon,
    placement: Step['placement'],
    before?: Step['before']
  ): Step => ({
    target: `[data-testid="${target}"]`,
    title: t(`${ns}.${key}.title`),
    content: t(`${ns}.${key}.content`),
    placement,
    skipBeacon: true,
    data: { icon },
    ...(before ? { before } : {}),
  });

  /** The steps of one create window, in order (SPEED-2095). The look-only
   * tour opens the window (`modal`) on each step; while the guide walks
   * someone through it, the card follows the window instead (see GuidedTour).
   * The whole window is the target, so its own buttons can be used then, and
   * the window moves aside so the card sits on its right. */
  const windowSteps = (
    panel: string,
    modal: NonNullable<TourModalRequest>,
    steps: [key: string, icon: LucideIcon, fields?: WindowField[]][],
    tab?: string
  ) =>
    steps.map(([key, icon, fields = []], index): Step => {
      const shown = step(
        key,
        panel,
        icon,
        'right',
        withPageState({ modal, windowStep: index, tab })
      );
      const window: WindowStepData = {
        step: index,
        last: index === steps.length - 1,
        tab,
        fields: fields.map(([field, testId, options]) => ({
          ...options,
          target: `[data-testid="${testId}"]`,
          title: t(`${ns}.fields.${field}.title`),
          content: t(`${ns}.fields.${field}.content`),
        })),
      };
      return { ...shown, data: { icon, window } };
    });

  return { step, windowSteps };
}

/** The title keys of the shared pages' steps, in order, without the hand-off
 * each tour adds at the end of a page. */
export const dataWorkTitleKeys = (ns: string) => {
  const keys = (names: string[]) => names.map((name) => `${ns}.${name}.title`);
  return {
    pipelines: keys([
      'createPipeline',
      'pipelineTemplate',
      'pipelineDetails',
      'uploadPipeline',
      'pipelinesFilters',
      'pipelinesList',
      'dataSources',
      'addDataSource',
      'dataSourceType',
      'dataSourceDetails',
      'dataSourceReview',
    ]),
    dataContracts: keys([
      'createContract',
      'contractBasics',
      'contractSchema',
      'contractSample',
      'contractQuality',
      'contractsTabs',
      'contractsFilters',
      'contractsList',
    ]),
    dataProducts: keys([
      'createProduct',
      'productBasics',
      'productSchedule',
      'productPipeline',
      'productAccess',
      'productContract',
      'productReview',
      'createLightweightProduct',
      'productsTabs',
      'productsFilters',
      'productsList',
    ]),
    catalog: keys(['catalogSearch', 'catalogFilters', 'catalogResults']),
  };
};

/** The steps of the shared pages, without the hand-off each tour adds at the
 * end of a page. */
export function dataWorkPages(ns: string, t: T, withPageState: WithPageState) {
  const { step, windowSteps } = tourSteps(ns, t, withPageState);
  // Nothing open: no form, no filter panel, the page's first tab.
  const plain = withPageState({});
  const filtersOpen = withPageState({ filterOpen: true });
  const sourcesTab = withPageState({ tab: 'connections' });
  // The pipelines page has a Data sources tab; these steps need the Pipelines
  // tab, so a tour started from Data sources switches to it.
  const pipelinesTab = withPageState({ tab: 'pipelines' });
  return {
    pipelines: [
      step(
        'createPipeline',
        'create-pipeline-button',
        Workflow,
        'bottom',
        pipelinesTab
      ),
      ...windowSteps('pipeline-create-panel', 'create-pipeline', [
        [
          'pipelineTemplate',
          LayoutGrid,
          [
            ['templateSearch', 'pipeline-template-search'],
            ['templatePick', 'template-grid'],
          ],
        ],
        [
          'pipelineDetails',
          PenLine,
          [
            ['pipelineName', 'pipeline-name-input', { required: true }],
            // The rest of the step depends on the template: a description,
            // and for most templates where the data is (a saved data source,
            // or an address and sign-in). One card covers all of it, so
            // whatever the template shows can be filled in.
            ['pipelineRest', 'pipeline-form'],
          ],
        ],
      ]),
      step(
        'uploadPipeline',
        'upload-pipeline-button',
        FileCode,
        'bottom',
        pipelinesTab
      ),
      step(
        'pipelinesFilters',
        'pipelines-filter',
        SlidersHorizontal,
        'left',
        withPageState({ tab: 'pipelines', filterOpen: true })
      ),
      step('pipelinesList', 'pipelines-list', LayoutGrid, 'top', pipelinesTab),
      step('dataSources', 'tab-connections', Plug, 'bottom', plain),
      step(
        'addDataSource',
        'new-connection-button',
        Plus,
        'bottom',
        sourcesTab
      ),
      ...windowSteps(
        'connection-form-modal',
        'add-data-source',
        [
          ['dataSourceType', Plug, [['sourcePick', 'connection-source-list']]],
          [
            'dataSourceDetails',
            KeyRound,
            [
              [
                'sourceReach',
                'connection-details',
                {
                  required: true,
                  ignore: '[data-testid="connection-name-input"]',
                },
              ],
              ['sourceName', 'connection-name-input'],
            ],
          ],
          [
            'dataSourceReview',
            ShieldCheck,
            [
              ['sourceTest', 'connection-test-button'],
              ['sourceScope', 'connection-scope'],
              ['sourceDescription', 'connection-description-input'],
            ],
          ],
        ],
        'connections'
      ),
    ],
    dataContracts: [
      step('createContract', 'dc-add-button', FileText, 'bottom', plain),
      ...windowSteps('dc-add-panel', 'create-contract', [
        [
          'contractBasics',
          FileText,
          [
            ['contractName', 'dc-name', { required: true }],
            [
              'contractStatus',
              'dc-status',
              // Agent access sits with the status, where MCP is on.
              { required: true, also: '[data-testid="dc-agent-access"]' },
            ],
            ['contractDescription', 'dc-description'],
          ],
        ],
        [
          'contractSchema',
          Columns3,
          [
            ['objectName', 'dc-object-name', { required: true }],
            ['physicalType', 'dc-physical-type-select', { required: true }],
            [
              'addColumn',
              'dc-add-property',
              { also: '[data-testid="dc-props-list"]' },
            ],
            [
              'importColumns',
              'dc-import-schema',
              {
                also: ['dc-import-panel', 'dc-import-notice', 'dc-props-list']
                  .map((id) => `[data-testid="${id}"]`)
                  .join(', '),
              },
            ],
          ],
        ],
        [
          'contractSample',
          Table2,
          [
            ['sampleAddRow', 'dc-sample-add-row'],
            [
              'sampleImport',
              'dc-sample-import',
              { also: '[data-testid="dc-sample-import-panel"]' },
            ],
            [
              'sampleTable',
              'dc-sample-table',
              {
                also: '[data-testid="dc-sample-undo"], [data-testid="dc-sample-notice"]',
              },
            ],
          ],
        ],
        [
          'contractQuality',
          ShieldCheck,
          [
            [
              'qualityAdd',
              'dc-quality-add',
              {
                // The form it opens, the checks added (each can be edited),
                // and the button again once the form is closed: it comes
                // back as a new button.
                also: ['dc-quality-form', 'dc-quality-row', 'dc-quality-add']
                  .map((id) => `[data-testid="${id}"]`)
                  .join(', '),
              },
            ],
          ],
        ],
      ]),
      step('contractsTabs', 'tab-team', Users, 'bottom', plain),
      step(
        'contractsFilters',
        'contracts-filter',
        SlidersHorizontal,
        'left',
        filtersOpen
      ),
      step('contractsList', 'contracts-list', LayoutGrid, 'top', plain),
    ],
    dataProducts: [
      step('createProduct', 'dp-open-add', Database, 'bottom', plain),
      ...windowSteps('dp-add-panel', 'create-data-product', [
        [
          'productBasics',
          Database,
          [
            ['productName', 'dp-name', { required: true }],
            ['productDescription', 'dp-description'],
          ],
        ],
        [
          'productSchedule',
          CalendarClock,
          [
            ['scheduleDate', 'dp-schedule-date', { required: true }],
            ['scheduleInterval', 'dp-interval'],
          ],
        ],
        [
          'productPipeline',
          Workflow,
          [
            ['pipelineSearch', 'dp-pipeline-search'],
            ['pipelinePick', 'dp-pipeline-list'],
          ],
        ],
        [
          'productAccess',
          Users,
          [
            ['productTeam', 'dp-team-status'],
            [
              'productVisibility',
              'dp-access-type',
              // A public product can also offer a preview.
              { required: true, also: '[data-testid="dp-enable-preview"]' },
            ],
            ['productDomain', 'dp-domain', { required: true }],
            // The whole block: the search box, the list of tags it opens and
            // the chosen tags.
            ['productTags', 'dp-tags'],
          ],
        ],
        [
          'productContract',
          FileText,
          [
            ['contractSearch', 'dp-contract-search'],
            ['contractPick', 'dp-contract-list'],
          ],
        ],
        ['productReview', CheckCircle2],
      ]),
      step(
        'createLightweightProduct',
        'lightweight-open-button',
        Zap,
        'bottom',
        plain
      ),
      step('productsTabs', 'tab-2', Users, 'bottom', plain),
      step(
        'productsFilters',
        'data-products-filter',
        SlidersHorizontal,
        'left',
        filtersOpen
      ),
      step('productsList', 'data-products-list', LayoutGrid, 'top', plain),
    ],
    catalog: [
      step('catalogSearch', 'catalog-search', Search, 'bottom', plain),
      step(
        'catalogFilters',
        'catalog-filter',
        SlidersHorizontal,
        'left',
        filtersOpen
      ),
      step('catalogResults', 'catalog-results', LayoutGrid, 'top', plain),
    ],
  };
}

/** The guided creations, on their page: the create button, then every step of
 * its window (see dataWorkPages). The same for every role that has these
 * pages. Keep in sync with the `task` tag on the backend's step lists
 * (backend/tour_assistant/views.py). */
export const CREATE_TASKS = {
  create_pipeline: { group: 'pipelines', indices: [0, 1, 2], window: true },
  add_data_source: {
    group: 'pipelines',
    indices: [7, 8, 9, 10],
    window: true,
  },
  create_contract: {
    group: 'dataContracts',
    indices: [0, 1, 2, 3, 4],
    window: true,
  },
  create_data_product: {
    group: 'dataProducts',
    indices: [0, 1, 2, 3, 4, 5, 6],
    window: true,
  },
} satisfies RoleTour['taskOrder'];

/** The first card of each guided creation hands over the real button, whose
 * click opens the window; the cards after it follow the window's own steps. */
export const createTaskCards = (
  ns: string,
  t: T
): ReturnType<RoleTour['interactiveStepData']> =>
  Object.fromEntries(
    Object.entries(CREATE_TASKS).map(([task, { indices }]) => [
      task,
      {
        [indices[0]]: {
          advanceOnTargetClick: true,
          interactiveHint: t(`${ns}.interactive.clickToOpen`),
        },
      },
    ])
  );
