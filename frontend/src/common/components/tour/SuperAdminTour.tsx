import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { useRouter } from 'next/router';
import {
  Activity,
  Building2,
  Languages,
  LayoutDashboard,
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
import {
  Joyride,
  STATUS,
  type Step,
  type EventData,
  type TourData,
} from 'react-joyride';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';
import {
  GROUP_ORDER,
  GROUP_PATH,
  NEXT_GROUP,
  PREV_GROUP,
  PATH_TO_GROUP,
  selectActiveTourGroup,
  selectTourCompletedFull,
  selectTourEntryIndex,
  selectActiveTourTask,
  selectTourSingleStep,
  type TourTask,
  selectTourScope,
  startTour,
  stopTour,
  requestTourModal,
  requestTourFilterOpen,
  requestTourTab,
  markTourCompleted,
  dismissTourCompletion,
  requestEntryCallout,
  type TourGroup,
  type TourModalRequest,
  type TourScope,
} from '@/common/redux/TourSlice';
import { disabledButtonError } from './tourSteps';
import { EMAIL_RE } from '@/common/components/SuperAdmin/shared/types';
import { TourTooltip } from './TourTooltip';
import TourCompletionModal from './TourCompletionModal';

// Bump this whenever the tour's steps change meaningfully (new steps,
// materially different content) — it resets the "seen" flag for everyone,
// so returning admins get the auto-start again instead of silently missing
// what's new. Bumped from the original shallow tour to this deeper one.
const TOUR_VERSION = 2;
const TOUR_SEEN_KEY = 'superAdminTourSeenVersion';

// Session-scoped (cleared when the tab closes, unlike TOUR_SEEN_KEY) so a
// tour survives an accidental page refresh instead of just vanishing —
// this is about surviving an F5, not resuming days later.
const TOUR_RESUME_KEY = 'superAdminTourResume';

// The "look for it here" callout (see requestEntryCallout below) only
// needs to point the entry point out once, ever — same one-and-done
// behavior as the entry-point dot badge in TopBar.
const SKIP_CALLOUT_SEEN_KEY = 'superAdminTourSkipCalloutSeen';

// How long a step's `before` hook will actually wait for its own target to
// exist and be visible, once it's dispatched the modal/filter/tab change
// that's supposed to reveal it. Kept comfortably under BEFORE_TIMEOUT_MS
// (below) so our own polling always gets to finish before react-joyride's
// watchdog forces the step to proceed regardless.
const TARGET_READY_TIMEOUT_MS = 7000;
const TARGET_READY_POLL_INTERVAL_MS = 100;

// react-joyride's own ceiling on a `before` hook's promise: if it hasn't
// resolved by this point, the library aborts it and proceeds anyway,
// treating the step as ready whether or not it actually is. Default is
// 5000ms; bumped so it never preempts our own TARGET_READY_TIMEOUT_MS wait.
const BEFORE_TIMEOUT_MS = 8000;

/**
 * Polls until `target` (the step's own CSS selector) exists and has a
 * layout box, or times out. This is what actually fixed the "tour lands
 * several steps ahead of where it should start" bug: a step whose target
 * lives behind a modal/tab-switch previously got a single FIXED delay
 * (`await sleep(250ms)`) before react-joyride checked for it exactly once,
 * synchronously, the moment the `before` hook's promise resolved — no
 * retry, no grace period. On a cold cross-page navigation the real page
 * routinely takes longer than that to render, so the check failed, and
 * react-joyride's fallback for "target not found" is to silently skip to
 * the NEXT step and try again — cascading through several steps in well
 * under a second each. Actually waiting for the target to be real removes
 * the need to guess a fixed delay at all.
 */
function waitForTarget(target: unknown, timeoutMs: number): Promise<void> {
  if (typeof target !== 'string') return Promise.resolve();
  return new Promise((resolve) => {
    const start = Date.now();
    const check = () => {
      const el = document.querySelector(target);
      if (
        (el && el.getClientRects().length > 0) ||
        Date.now() - start >= timeoutMs
      ) {
        resolve();
        return;
      }
      setTimeout(check, TARGET_READY_POLL_INTERVAL_MS);
    };
    check();
  });
}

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
// (backend/tour_assistant/views.py) and with this file's own groupSteps
// indices below.
const TASK_STEP_ORDER: Record<
  TourTask,
  { group: TourGroup; indices: number[] }
> = {
  invite_user: { group: 'accounts', indices: [0, 1, 3, 4, 2, 5] },
  // create_organization's groupSteps order already matches the real form
  // (name, then admin selector, then create) — no reordering needed here.
  create_organization: { group: 'organizations', indices: [0, 1, 2, 3] },
};

// Static, don't depend on any component state — hoisted so they keep the
// same object identity across every render. Passing a fresh object literal
// here on every render (as this used to) gives react-joyride's internal
// effects a new `options`/`styles` reference on every Redux-triggered
// re-render (and there are several per step, from `withPageState`'s own
// dispatches), which turned out to be part of what made a step's target
// lookup unreliable — see the `steps` useMemo below for the main fix.
export const JOYRIDE_OPTIONS = {
  primaryColor: 'rgb(var(--color-primary))',
  zIndex: 10001,
  spotlightRadius: 8,
  spotlightPadding: 6,
  width: 320,
  // Nothing on the page is clickable except the tooltip's own controls —
  // the tour drives every action (including opening modals) itself,
  // rather than waiting for a real click.
  blockTargetInteraction: true,
  // react-joyride's default for all three of these is "close", which
  // silently advances to the NEXT step (index + 1) rather than doing
  // nothing / ending the tour — so an accidental click on the dimmed
  // overlay (very easy to do while waiting for a slow page transition to
  // settle), a stray Escape press, or the tooltip's own X button were all
  // quietly skipping steps. Only the tooltip's own Back/Next/Skip buttons
  // should ever move the tour now.
  overlayClickAction: false as const,
  closeButtonAction: 'skip' as const,
  dismissKeyAction: false as const,
  // TopBar is a fixed 64px header — the default 20px scroll offset could
  // leave a target scrolled just enough to sit underneath it.
  scrollOffset: 88,
  // Safety net for the few steps with no `before` hook at all (e.g. the
  // dashboard group): react-joyride polls for their target up to this long
  // before giving up. Steps WITH a `before` hook are covered by
  // `waitForTarget`/BEFORE_TIMEOUT_MS instead — see the comment there.
  targetWaitTimeout: 6000,
  beforeTimeout: BEFORE_TIMEOUT_MS,
};

export const JOYRIDE_STYLES = {
  spotlight: {
    stroke: 'rgb(var(--color-primary))',
    strokeWidth: 2,
    className: 'tour-spotlight-pulse',
  },
};

export const SuperAdminTour = () => {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const router = useRouter();
  const activeGroup = useSelector(selectActiveTourGroup);
  const scope = useSelector(selectTourScope);
  const completedFull = useSelector(selectTourCompletedFull);
  const entryIndex = useSelector(selectTourEntryIndex);
  const activeTask = useSelector(selectActiveTourTask);
  const interactive = !!activeTask;
  const singleStep = useSelector(selectTourSingleStep);
  const { data: roleData } = useGetRealmRoleOfUserQuery();
  const isSuperAdmin = roleData?.user_data.role === 'super_admin';

  const currentGroup = PATH_TO_GROUP[router.pathname];
  const run =
    isSuperAdmin && activeGroup !== null && activeGroup === currentGroup;

  // Whether this mount has already made its one resume-or-autostart
  // decision — guards against a subtle race: on every render where
  // activeGroup is null (which includes the very first one, before any
  // resume attempt), a naive "sync sessionStorage to activeGroup" effect
  // would immediately delete the very entry the resume check is about to
  // read, and would also misfire every time a tour legitimately ends
  // (Skip/Finish also bring activeGroup back to null on the SAME mount).
  // Doing both the read and the write inside one effect, gated by this
  // ref, makes the decision atomic per mount.
  const hasResolvedInitialTourState = useRef(false);

  // Two things can start a tour on mount, checked in priority order:
  // 1. Resuming one that was active before an accidental page refresh —
  //    this reflects the admin's real in-progress state, so it wins.
  // 2. Auto-starting once per tour version, the first time a super admin
  //    lands on the dashboard — the entry point for the whole tour.
  //    Bumping TOUR_VERSION re-surfaces it for admins who already saw an
  //    older one.
  // Whenever a tour IS active (from either of those, or a normal in-app
  // start), this same effect keeps sessionStorage mirroring it so a
  // refresh has something to resume from.
  useEffect(() => {
    if (!isSuperAdmin) return;

    if (activeGroup && scope) {
      hasResolvedInitialTourState.current = true;
      try {
        window.sessionStorage.setItem(
          TOUR_RESUME_KEY,
          JSON.stringify({
            group: activeGroup,
            scope,
            entryIndex: entryIndex ?? undefined,
          })
        );
      } catch {
        // sessionStorage unavailable — a refresh just won't resume
      }
      return;
    }

    if (!hasResolvedInitialTourState.current && currentGroup) {
      hasResolvedInitialTourState.current = true;
      try {
        const raw = window.sessionStorage.getItem(TOUR_RESUME_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            group: TourGroup;
            scope: TourScope;
            entryIndex?: number;
          };
          if (
            parsed?.group === currentGroup &&
            (parsed.scope === 'page' || parsed.scope === 'full')
          ) {
            dispatch(
              startTour({
                group: parsed.group,
                scope: parsed.scope,
                entryIndex: parsed.entryIndex,
              })
            );
            return;
          }
        }
      } catch {
        // malformed/unavailable sessionStorage — fall through to auto-start
      }
    } else {
      hasResolvedInitialTourState.current = true;
    }

    try {
      window.sessionStorage.removeItem(TOUR_RESUME_KEY);
    } catch {
      // ignore
    }

    if (router.pathname !== GROUP_PATH.dashboard) return;
    let seenVersion = 0;
    try {
      seenVersion = Number(window.localStorage.getItem(TOUR_SEEN_KEY)) || 0;
    } catch {
      // localStorage unavailable — leave the tour off rather than force it
      seenVersion = TOUR_VERSION;
    }
    if (seenVersion < TOUR_VERSION)
      dispatch(startTour({ group: 'dashboard', scope: 'full' }));
  }, [
    isSuperAdmin,
    currentGroup,
    activeGroup,
    scope,
    entryIndex,
    router.pathname,
    dispatch,
  ]);

  // Every step declares exactly what real page state (modal / filter panel /
  // active tab) it needs, and this runs before that step is shown —
  // regardless of whether the admin got there via Next or Back — so the
  // page always matches whatever the current step is pointing at. Anything
  // left unset here is explicitly reset, the same way every step used to
  // pass `withModal(null)` to close a modal it didn't need.
  //
  // After dispatching, it waits for THIS step's own target to actually
  // exist (see `waitForTarget` above) rather than a fixed delay — a fixed
  // delay was a guess at how long the modal/tab change takes to render,
  // and on a cold cross-page navigation the real page routinely took
  // longer than that guess.
  //
  // Also memoized (like `groupSteps`/`steps`/`locale` below), since this
  // component re-renders on every tour-related Redux update — and there
  // are several per step, from this function's own dispatches. Without
  // memoization, `steps` (built from `groupSteps`, which closes over this)
  // got a brand-new array identity on every one of those re-renders, which
  // made react-joyride's step/target-tracking effects (they depend on
  // `steps`) less reliable too.
  const withPageState = useCallback(
    (opts: { modal?: TourModalRequest; filterOpen?: boolean; tab?: string }) =>
      async (data: TourData) => {
        dispatch(requestTourModal(opts.modal ?? null));
        dispatch(requestTourFilterOpen(opts.filterOpen ?? false));
        dispatch(requestTourTab(opts.tab ?? null));
        await waitForTarget(data.step.target, TARGET_READY_TIMEOUT_MS);
      },
    [dispatch]
  );

  const groupSteps: Record<TourGroup, Step[]> = useMemo(
    () => ({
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
    }),
    [t, withPageState]
  );

  // A full tour chains forward across pages automatically on finish, but
  // there was no way back — hitting "Back" on a page's very first step just
  // did nothing (TourTooltip hides Back entirely at index 0). This lets that
  // same gesture cross back into the PREVIOUS page's tour, landing on ITS
  // last step, so the whole thing feels like one continuous journey in
  // both directions. Only offered during a full tour: a page-scoped tour
  // is deliberately confined to the one page.
  const handleCrossPageBack = useCallback(() => {
    if (!currentGroup) return;
    const prev = PREV_GROUP[currentGroup];
    if (!prev) return;
    const prevStepCount = groupSteps[prev].length;
    dispatch(
      startTour({ group: prev, scope: 'full', entryIndex: prevStepCount - 1 })
    );
    router.push(GROUP_PATH[prev]);
  }, [currentGroup, groupSteps, dispatch, router]);

  const markSeen = () => {
    try {
      window.localStorage.setItem(TOUR_SEEN_KEY, String(TOUR_VERSION));
    } catch {
      // ignore — worst case the tour offers to run again next time
    }
  };

  const handleEvent = (data: EventData) => {
    if (data.status === STATUS.SKIPPED) {
      dispatch(stopTour());
      markSeen();
      // Instead of just telling them it's still there, TopBar reacts to
      // this by opening the profile menu itself and spotlighting the
      // "Take a tour" item — the same show-don't-tell language as the
      // rest of the tour. Only once, ever, not on every single skip.
      let skipCalloutSeen = true;
      try {
        skipCalloutSeen =
          window.localStorage.getItem(SKIP_CALLOUT_SEEN_KEY) === '1';
      } catch {
        // localStorage unavailable — treat as already seen rather than force it
      }
      if (!skipCalloutSeen) {
        dispatch(requestEntryCallout());
        try {
          window.localStorage.setItem(SKIP_CALLOUT_SEEN_KEY, '1');
        } catch {
          // ignore — worst case it shows again next time
        }
      }
      return;
    }
    if (data.status === STATUS.FINISHED) {
      // A page-scoped tour stops here even if there's more tour after it —
      // only 'full' chains through NEXT_GROUP.
      const next = scope === 'full' ? NEXT_GROUP[currentGroup] : null;
      if (next) {
        // Dispatch before navigating: the next page's own SuperAdminTour
        // instance reads `activeGroup` on mount, so the store must already
        // hold the new value by the time it renders.
        dispatch(startTour({ group: next, scope: 'full' }));
        router.push(GROUP_PATH[next]);
      } else {
        dispatch(stopTour());
        // Only a *full* tour reaching its natural end means the admin has
        // actually seen the whole onboarding flow — finishing just one
        // page's mini-tour (scope 'page') shouldn't suppress the real
        // auto-start the next time they land on the dashboard.
        if (scope === 'full') {
          markSeen();
          dispatch(markTourCompleted());
        }
      }
    }
  };

  // For a full tour, every step gets a "page 2 of 3"-style marker on top of
  // its own within-page step count — a page-scoped tour only ever has one
  // page, so it skips this entirely.
  const pageInfo = useMemo(
    () =>
      scope === 'full' && currentGroup
        ? {
            index: GROUP_ORDER.indexOf(currentGroup) + 1,
            total: GROUP_ORDER.length,
          }
        : undefined,
    [scope, currentGroup]
  );

  const canCrossPageBack =
    scope === 'full' && !!currentGroup && !!PREV_GROUP[currentGroup];

  // Trims (and reorders — see TASK_STEP_ORDER) the interactive walkthrough
  // to just the active task's own steps instead of that whole group's full
  // step list — so it ends right after the real action instead of
  // continuing into unrelated steps like the accounts table or pending
  // invitations tab.
  const activeTaskSteps = useMemo(() => {
    if (!activeTask) return null;
    const order = TASK_STEP_ORDER[activeTask];
    return order.group === currentGroup ? order : null;
  }, [activeTask, currentGroup]);

  // Extra tooltip metadata shown only during the tour assistant's
  // interactive walkthrough (never during the regular look-only "Take a
  // tour", where these targets aren't actually editable) — a short hint
  // confirming the field is live, and, for the email step, a check against
  // the real input's current value so a blank or invalid answer can't be
  // clicked past. Keyed by the step's absolute index within its group's
  // full step list (matching TASK_STEP_ORDER above).
  const interactiveStepData = useMemo<
    Record<
      TourTask,
      Record<
        number,
        { interactiveHint?: string; getValidationError?: () => string | null }
      >
    >
  >(
    () => ({
      invite_user: {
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
    }),
    [t]
  );

  const steps = useMemo(() => {
    if (!currentGroup) return [];
    const indices = activeTaskSteps
      ? activeTaskSteps.indices
      : singleStep && entryIndex !== null
        ? [entryIndex]
        : groupSteps[currentGroup].map((_, i) => i);
    return indices.map((absoluteIndex, i) => {
      const step = groupSteps[currentGroup][absoluteIndex];
      const isLastOfTask = !!activeTaskSteps && i === indices.length - 1;
      const interactiveData =
        activeTask && activeTaskSteps
          ? interactiveStepData[activeTask]?.[absoluteIndex]
          : undefined;
      return {
        ...step,
        data: {
          ...(step.data as object | undefined),
          page: pageInfo,
          // Only the first step needs this — it's what lets TourTooltip
          // show a Back button before index > 0 would normally allow it.
          onCrossPageBack:
            i === 0 && canCrossPageBack ? handleCrossPageBack : undefined,
          ...interactiveData,
          // The final step of an interactive task spotlights the real
          // action button (e.g. the real Send button) — showing the
          // tooltip's OWN "Finish" button right next to it was confusing
          // (which one actually finishes it?). Only the real button does.
          hidePrimaryButton: isLastOfTask || undefined,
        },
      };
    });
  }, [
    groupSteps,
    currentGroup,
    activeTask,
    activeTaskSteps,
    singleStep,
    entryIndex,
    interactiveStepData,
    pageInfo,
    canCrossPageBack,
    handleCrossPageBack,
  ]);

  const locale = useMemo(
    () => ({
      back: t('superAdminTour.back'),
      close: t('superAdminTour.close'),
      last: t('superAdminTour.last'),
      next: t('superAdminTour.next'),
      skip: t('superAdminTour.skip'),
    }),
    [t]
  );

  // Same object identity concern as `steps` above: a fresh literal every
  // render would make react-joyride's target tracking unreliable again, so
  // this only produces a new reference when `interactive` itself changes
  // (i.e. at the start of a new tour), not on every Redux-triggered
  // re-render. Only the tour assistant's task-driven walkthrough (e.g.
  // 'invite_user') sets `interactive: true` — the regular "Take a tour" is
  // deliberately look-only, so nothing is typed into real data by accident.
  const joyrideOptions = useMemo(
    () => ({ ...JOYRIDE_OPTIONS, blockTargetInteraction: !interactive }),
    [interactive]
  );

  if (!isSuperAdmin) return null;

  // The completion screen can outlive the tour page it was earned on (the
  // admin may click away before dismissing it), so it renders independently
  // of `currentGroup` below.
  if (!currentGroup) {
    return (
      <TourCompletionModal
        isOpen={completedFull}
        onClose={() => dispatch(dismissTourCompletion())}
      />
    );
  }

  return (
    <>
      <Joyride
        run={run}
        steps={steps}
        continuous
        scrollToFirstStep
        // Only set when this mount was entered via cross-page Back (see
        // handleCrossPageBack) or a task's own entry step — otherwise
        // undefined, so a normal start falls through to react-joyride's own
        // default of index 0. Translated from the absolute group-step index
        // the assistant returned to its position in the task's own
        // (possibly reordered) step list built above.
        initialStepIndex={
          entryIndex !== null && !singleStep
            ? (activeTaskSteps?.indices.indexOf(entryIndex) ?? entryIndex)
            : undefined
        }
        onEvent={handleEvent}
        tooltipComponent={TourTooltip}
        options={joyrideOptions}
        styles={JOYRIDE_STYLES}
        locale={locale}
      />
      <TourCompletionModal
        isOpen={completedFull}
        onClose={() => dispatch(dismissTourCompletion())}
      />
    </>
  );
};
