import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { useRouter } from 'next/router';
import {
  Joyride,
  STATUS,
  type Controls,
  type Step,
  type EventData,
  type TourData,
} from 'react-joyride';
import {
  selectActiveTourGroup,
  selectTourCompletedFull,
  selectTourEntryIndex,
  selectActiveTourTask,
  selectTourSingleStep,
  selectTourScope,
  startTour,
  stopTour,
  requestTourModal,
  requestTourFilterOpen,
  requestTourTab,
  requestTourWindowStep,
  markTourCompleted,
  dismissTourCompletion,
  requestEntryCallout,
  type TourGroup,
  type TourModalRequest,
  type TourScope,
} from '@/common/redux/TourSlice';
import { TourTooltip } from './TourTooltip';
import TourCompletionModal from './TourCompletionModal';
import { groupForPath, nextGroup, pathOfGroup, prevGroup } from './tourRoles';
import { useRoleTour } from './useRoleTour';
import { homeLayout } from './homeLayout';
import { followSpotlight, stopFollowingSpotlight } from './spotlightFollower';
import { fieldState } from './fieldCheck';
import { WINDOW_CARD_FLOATING } from './windowCardPlacement';

// What a tour is made of (pages, steps, texts, storage keys) comes from the
// definition of the signed-in person's role, see tourRoles.ts. This file is
// only the engine that runs it, and it renders nothing for a role that has no
// tour.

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

// How often the card checks which step of a create window is on screen while
// someone fills it in.
const WINDOW_FOLLOW_MS = 250;

/** Set on a step that shows one step of a create window (SPEED-2095). */
export type WindowStepData = {
  /** The window's step, counted from 0. */
  step: number;
  /** Its last step, where the window's own button creates the thing. */
  last: boolean;
  /** The tab of the page the window opens from, if it has tabs. */
  tab?: string;
  /** While someone fills the window in: a card per field of this step, in the
   * order they appear (`target` is the field's selector). */
  fields?: {
    target: string;
    title: string;
    content: string;
    /** The card does not move on before the field is filled in. */
    required?: boolean;
    /** Boxes inside the field that have a card of their own. */
    ignore?: string;
    /** What using the field brings up elsewhere in the window, usable too
     * while its card is shown (e.g. the row a new column is typed into). */
    also?: string;
  }[];
};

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

export const GuidedTour = () => {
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
  const roleTour = useRoleTour();

  const currentGroup = groupForPath(roleTour, router.pathname, homeLayout());
  const run =
    !!roleTour && activeGroup !== null && activeGroup === currentGroup;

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
  // 2. Auto-starting once per tour version, the first time a person lands on
  //    the first page of their tour — the entry point for the whole tour.
  //    Bumping the tour's version re-surfaces it for admins who already saw an
  //    older one.
  // Whenever a tour IS active (from either of those, or a normal in-app
  // start), this same effect keeps sessionStorage mirroring it so a
  // refresh has something to resume from.
  useEffect(() => {
    if (!roleTour) return;

    if (activeGroup && scope) {
      hasResolvedInitialTourState.current = true;
      // A walkthrough of a create window is not brought back after a refresh:
      // the window it was filling is gone, so it would only show an empty
      // page. Any other tour is, as before.
      if (activeTask && roleTour.taskOrder[activeTask]?.window) {
        try {
          window.sessionStorage.removeItem(roleTour.storageKeys.resume);
        } catch {
          // ignore
        }
        return;
      }
      try {
        window.sessionStorage.setItem(
          roleTour.storageKeys.resume,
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
        const raw = window.sessionStorage.getItem(roleTour.storageKeys.resume);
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
      window.sessionStorage.removeItem(roleTour.storageKeys.resume);
    } catch {
      // ignore
    }

    // The first page of the tour, under any of its addresses: sign-in lands on
    // /home, which shows the same dashboard as /home/dashboard where the home
    // page is the dashboard (see aliasHolds).
    const firstGroup = roleTour.groups[0];
    if (currentGroup !== firstGroup) return;
    let seenVersion = 0;
    try {
      seenVersion =
        Number(window.localStorage.getItem(roleTour.storageKeys.seen)) || 0;
    } catch {
      // localStorage unavailable — leave the tour off rather than force it
      seenVersion = roleTour.version;
    }
    if (seenVersion < roleTour.version)
      dispatch(startTour({ group: firstGroup, scope: 'full' }));
  }, [
    roleTour,
    currentGroup,
    activeGroup,
    scope,
    entryIndex,
    activeTask,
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
    (opts: {
      modal?: TourModalRequest;
      filterOpen?: boolean;
      tab?: string;
      windowStep?: number;
    }) =>
      async (data: TourData) => {
        dispatch(requestTourModal(opts.modal ?? null));
        dispatch(requestTourFilterOpen(opts.filterOpen ?? false));
        dispatch(requestTourTab(opts.tab ?? null));
        dispatch(requestTourWindowStep(opts.windowStep ?? null));
        await waitForTarget(data.step.target, TARGET_READY_TIMEOUT_MS);
      },
    [dispatch]
  );

  const groupSteps: Partial<Record<TourGroup, Step[]>> = useMemo(
    () => (roleTour ? roleTour.buildSteps(t, withPageState) : {}),
    [roleTour, t, withPageState]
  );

  // A full tour chains forward across pages automatically on finish, but
  // there was no way back — hitting "Back" on a page's very first step just
  // did nothing (TourTooltip hides Back entirely at index 0). This lets that
  // same gesture cross back into the PREVIOUS page's tour, landing on ITS
  // last step, so the whole thing feels like one continuous journey in
  // both directions. Only offered during a full tour: a page-scoped tour
  // is deliberately confined to the one page.
  const handleCrossPageBack = useCallback(() => {
    if (!roleTour || !currentGroup) return;
    const prev = prevGroup(roleTour, currentGroup);
    const prevPath = prev && pathOfGroup(roleTour, prev);
    if (!prev || !prevPath) return;
    const prevStepCount = groupSteps[prev]?.length ?? 0;
    dispatch(
      startTour({ group: prev, scope: 'full', entryIndex: prevStepCount - 1 })
    );
    router.push(prevPath);
  }, [roleTour, currentGroup, groupSteps, dispatch, router]);

  const markSeen = () => {
    if (!roleTour) return;
    try {
      window.localStorage.setItem(
        roleTour.storageKeys.seen,
        String(roleTour.version)
      );
    } catch {
      // ignore — worst case the tour offers to run again next time
    }
  };

  // react-joyride hands its controls to the event handler; kept so a click on
  // the page itself (see the effect below) can move the tour on.
  const controlsRef = useRef<Controls | null>(null);

  const handleEvent = (data: EventData, controls: Controls) => {
    controlsRef.current = controls;
    if (!roleTour || !currentGroup) return;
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
          window.localStorage.getItem(roleTour.storageKeys.skipCallout) === '1';
      } catch {
        // localStorage unavailable — treat as already seen rather than force it
      }
      if (!skipCalloutSeen) {
        dispatch(requestEntryCallout());
        try {
          window.localStorage.setItem(roleTour.storageKeys.skipCallout, '1');
        } catch {
          // ignore — worst case it shows again next time
        }
      }
      return;
    }
    if (data.status === STATUS.FINISHED) {
      // A page-scoped tour stops here even if there's more tour after it —
      // only 'full' chains on to the next page.
      const next = scope === 'full' ? nextGroup(roleTour, currentGroup) : null;
      const nextPath = next && pathOfGroup(roleTour, next);
      if (next && nextPath) {
        // Dispatch before navigating: the next page's own GuidedTour
        // instance reads `activeGroup` on mount, so the store must already
        // hold the new value by the time it renders.
        dispatch(startTour({ group: next, scope: 'full' }));
        router.push(nextPath);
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
      scope === 'full' && roleTour && currentGroup
        ? {
            index: roleTour.groups.indexOf(currentGroup) + 1,
            total: roleTour.groups.length,
          }
        : undefined,
    [scope, roleTour, currentGroup]
  );

  const canCrossPageBack =
    scope === 'full' &&
    !!roleTour &&
    !!currentGroup &&
    !!prevGroup(roleTour, currentGroup);

  // Trims (and reorders — see the role's taskOrder) the interactive walkthrough
  // to just the active task's own steps instead of that whole group's full
  // step list — so it ends right after the real action instead of
  // continuing into unrelated steps like the accounts table or pending
  // invitations tab.
  const activeTaskSteps = useMemo(() => {
    if (!activeTask) return null;
    const order = roleTour?.taskOrder[activeTask];
    return order && order.group === currentGroup ? order : null;
  }, [activeTask, roleTour, currentGroup]);

  // Extra tooltip metadata shown only during the tour assistant's
  // interactive walkthrough (never during the regular look-only "Take a
  // tour", where these targets aren't actually editable): a short hint and a
  // check against the real field, so a blank or invalid answer can't be
  // clicked past. Keyed by the step's absolute index within its group's
  // full step list (matching the role's taskOrder).
  const interactiveStepData = useMemo(
    () => roleTour?.interactiveStepData(t) ?? {},
    [roleTour, t]
  );

  const steps = useMemo(() => {
    if (!currentGroup) return [];
    const groupList = groupSteps[currentGroup] ?? [];
    const indices = activeTaskSteps
      ? activeTaskSteps.indices
      : singleStep && entryIndex !== null
        ? [entryIndex]
        : groupList.map((_, i) => i);
    return indices.flatMap((absoluteIndex, i): Step[] => {
      const step = groupList[absoluteIndex];
      const isLastOfTask = !!activeTaskSteps && i === indices.length - 1;
      const interactiveData =
        activeTask && activeTaskSteps
          ? interactiveStepData[activeTask]?.[absoluteIndex]
          : undefined;
      // A step of a create window (SPEED-2095). The look-only tour opens the
      // window on that step itself; while the assistant walks someone through
      // it, they opened it with the real button and move through it with the
      // window's own buttons, so the step only keeps the page's tab and the
      // card follows the window (see the effect below).
      const windowStep = (step.data as { window?: WindowStepData } | undefined)
        ?.window;
      const followsWindow = !!activeTaskSteps && !!windowStep;
      const windowHint =
        followsWindow &&
        t(
          windowStep.last ? 'tourGuide.window.finish' : 'tourGuide.window.next'
        );
      const card = {
        ...step,
        ...(followsWindow
          ? {
              before: withPageState({ tab: windowStep.tab }),
              // The window stays usable: no overlay, no spotlight. The card
              // sits beside it and rings the field it talks about.
              hideOverlay: true,
              // The card is not a dialog here: the person types in the
              // window, so the card must not pull the cursor back to itself.
              disableFocusTrap: true,
            }
          : {}),
        // Next to the window, or at the bottom of a narrow screen.
        ...(windowStep ? { floatingOptions: WINDOW_CARD_FLOATING } : {}),
        // While the person really uses the page, the spotlight also takes in
        // a list that opens under the target (see spotlightFollower.ts).
        ...(activeTask && !followsWindow && typeof step.target === 'string'
          ? { spotlightTarget: followSpotlight.bind(null, step.target) }
          : {}),
        data: {
          ...(step.data as object | undefined),
          absoluteIndex,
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
      if (!followsWindow) return [card];
      // While someone fills the window in, its step opens with this card and
      // then has a card per field, moved through with the card's own Next and
      // Back. The last card of the step says to press the window's own Next;
      // the card never goes back into an earlier step of the window by
      // itself, the window's Back does that.
      const fields = windowStep.fields ?? [];
      const lastCard = (extra: object) => ({
        hidePrimaryButton: true,
        footerHint: windowHint,
        ...extra,
      });
      return [
        {
          ...card,
          data: {
            ...card.data,
            hideBack: true,
            // The overview of the step: read it, then go on with the card. A
            // step with nothing to fill in only lets the window's Next be used.
            lockWindow: fields.length ? 'all' : 'next',
            ...(fields.length
              ? { hidePrimaryButton: undefined }
              : lastCard({})),
          },
        },
        ...fields.map((field, k) => ({
          target: step.target,
          title: field.title,
          content: field.content,
          placement: step.placement,
          skipBeacon: true,
          hideOverlay: true,
          disableFocusTrap: true,
          floatingOptions: WINDOW_CARD_FLOATING,
          before: withPageState({ tab: windowStep.tab }),
          data: {
            icon: (step.data as { icon?: unknown } | undefined)?.icon,
            window: windowStep,
            absoluteIndex,
            page: pageInfo,
            highlight: field.target,
            also: field.also,
            lockWindow: k === fields.length - 1 ? 'field-next' : 'field',
            ...(field.required
              ? {
                  getValidationError: () => {
                    const state = fieldState(
                      document.querySelector(field.target),
                      field.ignore
                    );
                    if (state === 'empty')
                      return t('tourGuide.window.required');
                    if (state === 'invalid')
                      return t('tourGuide.window.invalid');
                    return null;
                  },
                }
              : {}),
            ...(k === fields.length - 1 ? lastCard({}) : {}),
          },
        })),
      ];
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
    withPageState,
    t,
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

  // The real button a task starts from (Invite, Create team) is clickable
  // during the assistant's walkthrough. Pressing it used to open the form while
  // the card stayed on the "click this button" step, so the card is moved on
  // by the click itself, the same as by its own Next button.
  useEffect(() => {
    if (!run || !interactive) return;
    const onClick = (e: MouseEvent) => {
      const controls = controlsRef.current;
      if (!controls) return;
      const step = steps[controls.info().index];
      const data = step?.data as { advanceOnTargetClick?: boolean } | undefined;
      if (!data?.advanceOnTargetClick || typeof step.target !== 'string')
        return;
      const el = document.querySelector(step.target);
      if (el && e.target instanceof Node && el.contains(e.target)) {
        // After the page has reacted to the click.
        window.setTimeout(() => controls.next(), 0);
      }
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [run, interactive, steps]);

  // While someone fills in a create window, the card shows the step the window
  // is on, whichever way they got there: its Next (only once the step's own
  // checks pass), its Back, or a click on a step it has already been through.
  useEffect(() => {
    if (!run || !interactive) return;
    const timer = window.setInterval(() => {
      const controls = controlsRef.current;
      const shown = document.querySelector('[data-entity-step]');
      if (!controls || !shown) return;
      const onScreen = Number(shown.getAttribute('data-entity-step'));
      const windowOf = (index: number) =>
        (steps[index]?.data as { window?: WindowStepData } | undefined)?.window
          ?.step;
      // Inside one step of the window the card's own buttons move between
      // its fields; only a change of step brings the card to its first card.
      if (windowOf(controls.info().index) === onScreen) return;
      const index = steps.findIndex((_, i) => windowOf(i) === onScreen);
      if (index >= 0) controls.go(index);
    }, WINDOW_FOLLOW_MS);
    return () => window.clearInterval(timer);
  }, [run, interactive, steps]);

  // The stand-in the spotlight frames only lives while the walkthrough runs.
  useEffect(() => {
    if (!run || !interactive) stopFollowingSpotlight();
    return () => stopFollowingSpotlight();
  }, [run, interactive]);

  if (!roleTour) return null;

  // The completion screen can outlive the tour page it was earned on (the
  // admin may click away before dismissing it), so it renders independently
  // of `currentGroup` below.
  if (!currentGroup) {
    return (
      <TourCompletionModal
        tour={roleTour}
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
            ? activeTaskSteps
              ? Math.max(
                  0,
                  steps.findIndex(
                    (step) =>
                      (step.data as { absoluteIndex?: number })
                        .absoluteIndex === entryIndex
                  )
                )
              : entryIndex
            : undefined
        }
        onEvent={handleEvent}
        tooltipComponent={TourTooltip}
        options={joyrideOptions}
        styles={JOYRIDE_STYLES}
        locale={locale}
      />
      <TourCompletionModal
        tour={roleTour}
        isOpen={completedFull}
        onClose={() => dispatch(dismissTourCompletion())}
      />
    </>
  );
};
