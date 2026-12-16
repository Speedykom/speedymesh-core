import { createSlice } from '@reduxjs/toolkit';

export type TourGroup =
  | 'dashboard'
  | 'accounts'
  | 'organizations'
  | 'teams'
  | 'pipelines'
  | 'dataContracts'
  | 'dataProducts'
  | 'catalog'
  // The standard user's other pages (SPEED-2152).
  | 'discover'
  | 'accessRequests'
  | 'charts'
  | 'dashboards'
  | 'auditTrail';

/** Which real, page-owned modal (if any) the tour currently wants open. */
export type TourModalRequest =
  | 'invite-user'
  | 'create-org'
  | 'create-team'
  // The step-by-step create windows of a team admin's work (SPEED-2095).
  | 'create-pipeline'
  | 'add-data-source'
  | 'create-contract'
  | 'create-data-product'
  // The window where someone asks a product's owners for access (SPEED-2152).
  | 'request-access'
  | null;

/** Which tab (if any) the tour wants the host page switched to, e.g. Accounts' 'pendingInvitations'. */
export type TourTabRequest = string | null;

/**
 * 'page' stops the tour after the current group finishes; 'full' keeps
 * chaining through the pages of the role's tour until there's nothing left,
 * matching what "Take a tour" used to always do unconditionally.
 */
export type TourScope = 'page' | 'full';

/**
 * A task-tagged step (from the tour assistant, e.g. matching "how do I
 * invite a user?") the tour is currently walking through interactively.
 * Drives two things in GuidedTour: `blockTargetInteraction` turns off
 * (the admin types into the real field, unlike the look-only regular tour),
 * and the step list is trimmed to just this task's own steps — so it ends
 * right after the real action completes instead of continuing into the
 * rest of that page's unrelated steps.
 */
export type TourTask =
  | 'invite_user'
  | 'create_organization'
  | 'create_team'
  | 'create_pipeline'
  | 'add_data_source'
  | 'create_contract'
  | 'create_data_product'
  | 'request_access';

/** The create window each guided task is filled in (SPEED-2095): while the
 * assistant walks someone through it, the window ends the walkthrough when it
 * is saved or closed. */
export const TASK_WINDOW: Partial<Record<TourTask, TourModalRequest>> = {
  create_pipeline: 'create-pipeline',
  add_data_source: 'add-data-source',
  create_contract: 'create-contract',
  create_data_product: 'create-data-product',
  request_access: 'request-access',
};

const initialState = {
  // Which page's mini-tour is currently active, if any. Stored in Redux
  // (rather than component state) because each page fully unmounts the
  // component tree on navigation — this is what lets the tour survive
  // moving from one page of the tour to the next.
  activeGroup: null as TourGroup | null,
  // Whether the active tour should chain into the next page on finish ('full')
  // or stop after this one group ('page'). Null only when no tour is active.
  scope: null as TourScope | null,
  // The real modal (Invite User, Create Organization, ...) the tour wants
  // the host page to open right now, so the tour can walk through its
  // fields rather than just pointing at the button that opens it.
  modalRequest: null as TourModalRequest,
  // Whether the tour wants the host page's FilterPanel forced open right
  // now, so a filter step can actually show the filter options rather than
  // just pointing at the closed toggle button.
  filterOpenRequest: false,
  // Which tab the tour wants the host page switched to right now, so a
  // step can show that tab's real content instead of just the tab button.
  tabRequest: null as TourTabRequest,
  // Which step of the open create window the tour wants shown (SPEED-2095),
  // so a look-only tour can go through a step-by-step window.
  windowStepRequest: null as number | null,
  // Which step index a freshly-mounted group's Joyride should open on,
  // instead of the usual 0 — set when the admin clicks "Back" on the very
  // first step of a page (during a full tour) to land on the PREVIOUS
  // page's last step, so crossing pages backward feels continuous.
  entryIndex: null as number | null,
  // True right after a *full* tour reaches its natural end (not on skip) —
  // shows a one-off completion screen. Separate from activeGroup/scope so
  // it survives the stopTour() reset that clears everything else.
  completedFull: false,
  // True right after the admin clicks Skip — TopBar opens its own profile
  // menu and spotlights the "Take a tour" item once, so leaving the tour
  // shows (rather than tells) them where to find it again.
  entryCalloutRequested: false,
  // Set for a tour assistant-triggered walkthrough of a task step (e.g.
  // 'invite_user'); null for every normal "Take a tour" run.
  activeTask: null as TourTask | null,
  // Set when the assistant matched one standalone step (no task): the tour
  // shows just that step and ends, instead of continuing through the rest
  // of the page's unrelated steps.
  singleStep: false,
};

const tourSlice = createSlice({
  name: 'tour',
  initialState,
  reducers: {
    startTour: (
      state,
      action: {
        payload: {
          group: TourGroup;
          scope: TourScope;
          entryIndex?: number;
          task?: TourTask | null;
          single?: boolean;
        };
      }
    ) => {
      state.activeGroup = action.payload.group;
      state.scope = action.payload.scope;
      state.modalRequest = null;
      state.filterOpenRequest = false;
      state.tabRequest = null;
      state.windowStepRequest = null;
      state.entryIndex = action.payload.entryIndex ?? null;
      state.activeTask = action.payload.task ?? null;
      state.singleStep = !!action.payload.single && !action.payload.task;
      // A completion screen the admin never dismissed (e.g. clicked away
      // instead of "Got it") would otherwise still be sitting there,
      // stacked on top of this freshly-started tour.
      state.completedFull = false;
    },
    stopTour: (state) => {
      state.activeGroup = null;
      state.scope = null;
      state.modalRequest = null;
      state.filterOpenRequest = false;
      state.tabRequest = null;
      state.windowStepRequest = null;
      state.entryIndex = null;
      state.activeTask = null;
      state.singleStep = false;
    },
    requestTourModal: (state, action: { payload: TourModalRequest }) => {
      state.modalRequest = action.payload;
    },
    requestTourFilterOpen: (state, action: { payload: boolean }) => {
      state.filterOpenRequest = action.payload;
    },
    requestTourTab: (state, action: { payload: TourTabRequest }) => {
      state.tabRequest = action.payload;
    },
    requestTourWindowStep: (state, action: { payload: number | null }) => {
      state.windowStepRequest = action.payload;
    },
    markTourCompleted: (state) => {
      state.completedFull = true;
    },
    dismissTourCompletion: (state) => {
      state.completedFull = false;
    },
    requestEntryCallout: (state) => {
      state.entryCalloutRequested = true;
    },
    dismissEntryCallout: (state) => {
      state.entryCalloutRequested = false;
    },
  },
});

export const {
  startTour,
  stopTour,
  requestTourModal,
  requestTourFilterOpen,
  requestTourTab,
  requestTourWindowStep,
  markTourCompleted,
  dismissTourCompletion,
  requestEntryCallout,
  dismissEntryCallout,
} = tourSlice.actions;

export default tourSlice.reducer;

export const selectActiveTourGroup = (state: any) =>
  state.tour.activeGroup as TourGroup | null;

export const selectTourScope = (state: any) =>
  state.tour.scope as TourScope | null;

export const selectTourModalRequest = (state: any) =>
  state.tour.modalRequest as TourModalRequest;

export const selectTourFilterOpenRequest = (state: any) =>
  state.tour.filterOpenRequest as boolean;

export const selectTourTabRequest = (state: any) =>
  state.tour.tabRequest as TourTabRequest;

export const selectTourWindowStepRequest = (state: any) =>
  (state.tour.windowStepRequest ?? null) as number | null;

export const selectTourCompletedFull = (state: any) =>
  state.tour.completedFull as boolean;

export const selectTourEntryIndex = (state: any) =>
  state.tour.entryIndex as number | null;

export const selectEntryCalloutRequested = (state: any) =>
  state.tour.entryCalloutRequested as boolean;

export const selectTourSingleStep = (state: any) =>
  state.tour.singleStep as boolean;

export const selectActiveTourTask = (state: any) =>
  state.tour.activeTask as TourTask | null;
