import { Pencil, X } from 'lucide-react';
import {
  useEffect,
  useState,
  type ComponentType,
  type MouseEvent,
} from 'react';
import type { TooltipRenderProps } from 'react-joyride';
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
  const showBack = index > 0 || !!onCrossPageBack;

  const [validationError, setValidationError] = useState<string | null>(null);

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
      className="tour-tooltip-pop-in w-[340px] bg-white rounded-xl shadow-2xl ring-1 ring-black/[0.03] border border-hairline overflow-hidden"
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
              {t('superAdminTour.clickRealButton')}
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
