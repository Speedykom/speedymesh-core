import { Pencil, X } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type MouseEvent,
} from 'react';
import type { TooltipRenderProps } from 'react-joyride';
import { lockWindow, type WindowLock } from './windowLock';

// What the card says when someone clicks a locked part of the window.
const LOCKED_HINT: Record<WindowLock, string> = {
  all: 'tourGuide.window.lockedOverview',
  field: 'tourGuide.window.lockedField',
  'field-next': 'tourGuide.window.lockedNext',
  next: 'tourGuide.window.lockedButton',
};
// How long the card shakes.
const NUDGE_MS = 400;
import { useTranslation } from 'react-i18next';

type StepIconComponent = ComponentType<{ className?: string }>;
type PageInfo = { index: number; total: number };

export const TourTooltip = ({
  step,
  index,
  size,
  isLastStep,
  backProps,
  closeProps,
  primaryProps,
  skipProps,
  tooltipProps,
}: TooltipRenderProps) => {
  const { t } = useTranslation();
  const stepData = step.data as
    | {
        icon?: StepIconComponent;
        page?: PageInfo;
        onCrossPageBack?: () => void;
        // Set only during the tour assistant's interactive walkthrough
        // (see the role's interactiveStepData in tourRoles.ts) — never during the
        // regular look-only "Take a tour".
        interactiveHint?: string;
        getValidationError?: () => string | null;
        hidePrimaryButton?: boolean;
        // While someone fills in a create window (SPEED-2095), the card
        // follows the window's own Next and Back, so it offers neither, and
        // says what to do instead of "click the highlighted button".
        hideBack?: boolean;
        footerHint?: string;
        advanceOnTargetClick?: boolean;
        // The field this card talks about, ringed while the card is shown.
        highlight?: string;
        // What using that field brings up in the window, usable too.
        also?: string;
        // What of the create window can be used while this card is shown.
        lockWindow?: WindowLock;
        // Set on the cards of a create window's steps (SPEED-2095).
        window?: unknown;
      }
    | undefined;
  const StepIcon = stepData?.icon;
  const pageInfo = stepData?.page;
  const onCrossPageBack = stepData?.onCrossPageBack;
  const interactiveHint = stepData?.interactiveHint;
  const getValidationError = stepData?.getValidationError;
  const hidePrimaryButton = stepData?.hidePrimaryButton;
  // Normally Back only appears once there's a previous step ON THIS PAGE
  // (index > 0). The very first step of a page can ALSO offer Back when a
  // full tour crossed into it from the page before — that's carried as
  // `onCrossPageBack` instead of react-joyride's own `backProps`, since at
  // index 0 there's no in-page step for react-joyride's own control to
  // step back to.
  const showBack = !stepData?.hideBack && (index > 0 || !!onCrossPageBack);

  const [validationError, setValidationError] = useState<string | null>(null);

  // Once someone fixes what the card asked for, its message goes away at once,
  // instead of staying red until the next press of Next.
  useEffect(() => {
    if (!validationError || !getValidationError) return;
    const recheck = () => {
      if (!getValidationError()) setValidationError(null);
    };
    document.addEventListener('input', recheck, true);
    document.addEventListener('click', recheck, true);
    return () => {
      document.removeEventListener('input', recheck, true);
      document.removeEventListener('click', recheck, true);
    };
  }, [validationError, getValidationError]);

  // Rings the field the card talks about, while someone fills in a create
  // window: the window stays usable then, so there is no spotlight on it.
  const highlight = stepData?.highlight;
  const also = stepData?.also;

  // Only what this card is about can be used in the window (see windowLock).
  const lock = stepData?.lockWindow;
  const panelSelector = typeof step.target === 'string' ? step.target : null;
  // A click on a locked part of the window: the card shakes and says what to
  // do instead, every time, so a click is never just ignored.
  const [nudged, setNudged] = useState(false);
  const [shaking, setShaking] = useState(false);
  useEffect(() => {
    setNudged(false);
  }, [index]);
  useEffect(() => {
    if (!shaking) return;
    const timer = window.setTimeout(() => setShaking(false), NUDGE_MS);
    return () => window.clearTimeout(timer);
  }, [shaking]);
  useEffect(() => {
    if (!lock || !panelSelector) return;
    const panel = document.querySelector(panelSelector);
    if (!panel) return;
    return lockWindow(
      panel,
      lock,
      highlight,
      () => {
        setNudged(true);
        setShaking(false);
        window.requestAnimationFrame(() => setShaking(true));
      },
      // They are now using what the card is about: the nudge has done its job.
      () => setNudged(false),
      also
    );
  }, [lock, panelSelector, highlight, also]);

  // On a narrow screen the card of a create window sits across the bottom of
  // the screen (see WINDOW_CARD_FLOATING): the window keeps the card's height
  // free below itself, so the card never covers the window's own buttons.
  const cardRef = useRef<HTMLDivElement>(null);
  const onWindow = !!stepData?.window;
  useEffect(() => {
    const card = cardRef.current;
    if (!onWindow || !card) return;
    const root = document.documentElement;
    const report = () =>
      root.style.setProperty('--tour-card-height', `${card.offsetHeight}px`);
    report();
    root.setAttribute('data-tour-window-card', '');
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(report);
    observer?.observe(card);
    return () => {
      observer?.disconnect();
      root.style.removeProperty('--tour-card-height');
      root.removeAttribute('data-tour-window-card');
    };
  }, [onWindow, index]);

  useEffect(() => {
    if (!highlight) return;
    const el = document.querySelector(highlight);
    el?.classList.add('tour-field-highlight');
    el?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    return () => el?.classList.remove('tour-field-highlight');
  }, [highlight]);

  // A stale error from the previous step (or a previous attempt on this
  // same step) shouldn't linger once the admin has moved on.
  useEffect(() => {
    setValidationError(null);
  }, [index]);

  // Gates the real advance behind `getValidationError` (interactive
  // walkthrough steps only, e.g. checking the real email field isn't blank
  // or malformed) — shows the error and refuses to advance instead of
  // silently moving on to a step whose answer never got filled in.
  const handlePrimaryClick = (e: MouseEvent<HTMLElement>) => {
    // A card that waits for the real button (Invite, Create…) presses it,
    // so the card's own Next opens the same window instead of moving on to
    // a step whose window never opened.
    if (stepData?.advanceOnTargetClick && typeof step.target === 'string') {
      const real = document.querySelector<HTMLElement>(step.target);
      if (real) {
        real.click();
        return;
      }
    }
    if (getValidationError) {
      const error = getValidationError();
      if (error) {
        setValidationError(error);
        return;
      }
    }
    setValidationError(null);
    primaryProps.onClick(e);
  };

  // Right Arrow / Enter mirrors the Next (or Done) button, Left Arrow
  // mirrors Back — react-joyride only wires up Escape itself, so this is
  // the tooltip's own listener rather than something react-joyride exposes
  // a prop for. Skipped while the admin is actually typing somewhere (e.g.
  // a spotlighted field) so it doesn't hijack normal text input.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement | null)?.tagName;
      if (targetTag === 'INPUT' || targetTag === 'TEXTAREA') return;
      if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault();
        if (!hidePrimaryButton) {
          handlePrimaryClick(e as unknown as MouseEvent<HTMLElement>);
        }
      } else if (e.key === 'ArrowLeft' && showBack) {
        e.preventDefault();
        if (index > 0) {
          backProps.onClick(e as unknown as MouseEvent<HTMLElement>);
        } else {
          onCrossPageBack?.();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    primaryProps,
    backProps,
    onCrossPageBack,
    index,
    showBack,
    hidePrimaryButton,
  ]);

  return (
    <div
      {...tooltipProps}
      ref={cardRef}
      className={`tour-tooltip-pop-in w-[340px] max-w-[calc(100vw-1.5rem)] bg-white rounded-xl shadow-2xl ring-1 ring-black/[0.03] border border-hairline overflow-hidden ${shaking ? 'tour-card-nudge' : ''}`}
    >
      <div className="flex items-center gap-3 px-5 pt-5 pb-1">
        {StepIcon && (
          <div className="w-9 h-9 rounded-[8px] bg-primary/10 ring-1 ring-primary/15 flex items-center justify-center shrink-0">
            <StepIcon className="w-[18px] h-[18px] text-primary" />
          </div>
        )}
        <div className="flex-1 min-w-0">
          {step.title && (
            <p className="text-[15px] font-semibold text-ink leading-5">
              {step.title}
            </p>
          )}
          <p className="text-[11px] font-medium text-tremor-content-subtle mt-0.5">
            {pageInfo
              ? `${t('superAdminTour.pageIndicator', { index: pageInfo.index, total: pageInfo.total })} · ${index + 1}/${size}`
              : `${index + 1} / ${size}`}
          </p>
        </div>
        <button
          {...closeProps}
          title={undefined}
          className="p-1 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {step.content && (
        <div className="px-5 pb-2 pt-2">
          <p className="text-[13px] text-muted leading-5">{step.content}</p>
        </div>
      )}

      {interactiveHint && (
        <div className="px-5 pb-3">
          <p className="flex items-center gap-1.5 text-[12px] font-medium text-primary">
            <Pencil className="w-3 h-3 shrink-0" />
            {interactiveHint}
          </p>
        </div>
      )}

      {nudged && lock && !validationError && (
        <div className="px-5 pb-3">
          <p
            role="status"
            data-testid="tour-locked-hint"
            className="text-[12px] font-medium text-amber-700"
          >
            {t(LOCKED_HINT[lock])}
          </p>
        </div>
      )}

      {validationError && (
        <div className="px-5 pb-3">
          <p className="text-[12px] font-medium text-danger">
            {validationError}
          </p>
        </div>
      )}

      {/*
        This footer used to also render a row of `size` progress dots on the
        left (justify-between). With an 11-step group that, combined with
        Back+Skip+Next, made the row wider than the 340px card — it silently
        overflowed past the card's `overflow-hidden` edge, clipping the Next
        button flush against the corner. No amount of padding could fix that
        (padding only shrinks the available space further, worsening it) —
        the row genuinely didn't fit. The dots were redundant with the
        "{index+1}/{size}" counter already shown in the header above, so
        they're dropped here rather than trying to shrink them to fit.
      */}
      <div className="flex items-center justify-end px-5 py-5 border-t border-hairline bg-gray-50/60">
        <div className="flex items-center gap-2">
          {showBack && (
            <button
              {...(index > 0 ? backProps : { onClick: onCrossPageBack })}
              title={undefined}
              className="h-[30px] px-3 text-[13px] text-muted hover:text-ink transition-colors"
            >
              {step.locale.back}
            </button>
          )}
          {!isLastStep && (
            <button
              {...skipProps}
              title={undefined}
              className="h-[30px] px-3 text-[13px] text-muted hover:text-ink transition-colors"
            >
              {step.locale.skip}
            </button>
          )}
          {hidePrimaryButton ? (
            <p className="h-[30px] flex items-center px-1 text-[12px] font-medium text-primary">
              {stepData?.footerHint ?? t('superAdminTour.clickRealButton')}
            </p>
          ) : (
            <button
              {...primaryProps}
              onClick={handlePrimaryClick}
              title={undefined}
              className="h-[30px] px-4 bg-primary hover:bg-primary-hover text-white rounded-[6px] text-[13px] font-medium transition-colors"
            >
              {isLastStep ? step.locale.last : step.locale.next}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
