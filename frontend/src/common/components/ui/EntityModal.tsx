import React, { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, ChevronRight, Check } from 'lucide-react';
import Button from '@/common/components/ui/Button';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import Modal from '@/common/components/ui/Modal';

export interface EntityModalStep {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  subtitle: string;
}

interface EntityModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  steps: EntityModalStep[];
  currentStep: number;
  visitedSteps: Set<number>;
  isStepValid: (step: number) => boolean;
  onStepClick: (step: number) => void;
  onPrevious: () => void;
  onNext: () => void;
  onSubmit: () => void | Promise<void>;
  cancelLabel?: string;
  previousLabel?: string;
  nextLabel?: string;
  submitLabel?: string;
  isSubmitDisabled?: boolean;
  isSubmitting?: boolean;
  hideFooter?: boolean;
  /** Width and height of the popup. `md` (default) is the usual size; `sm` suits short forms, `lg` gives forms with tables more room. */
  size?: 'sm' | 'md' | 'lg';
  /** Shown as a banner above the footer — for submit-time errors that would otherwise be hidden behind the modal. */
  error?: string | null;
  children: ReactNode;
  'data-testid'?: string;
  closeTestId?: string;
  prevTestId?: string;
  nextTestId?: string;
  cancelTestId?: string;
  submitTestId?: string;
  /** A second way to finish, shown beside the submit button on the last
   *  step only (e.g. "Save as draft" next to "Submit for review"). */
  secondaryAction?: {
    label: string;
    onClick: () => void | Promise<void>;
    disabled?: boolean;
    testId?: string;
  };
  /** The guided tour is on this window: it moves aside for the tour's card. */
  dockedForTour?: boolean;
}

const WIDTHS = { sm: '672px', md: '896px', lg: '1152px' };

export const EntityModal = ({
  isOpen,
  onClose,
  title,
  subtitle,
  steps,
  currentStep,
  visitedSteps,
  isStepValid,
  onStepClick,
  onPrevious,
  onNext,
  onSubmit,
  cancelLabel,
  previousLabel,
  nextLabel,
  submitLabel,
  isSubmitDisabled = false,
  isSubmitting = false,
  hideFooter = false,
  size = 'md',
  error,
  children,
  'data-testid': dataTestId,
  dockedForTour = false,
  closeTestId,
  prevTestId,
  nextTestId,
  cancelTestId,
  submitTestId,
  secondaryAction,
}: EntityModalProps) => {
  const { t } = useTranslation();

  const totalSteps = steps.length;
  const isLastStep = currentStep === totalSteps - 1;
  const isFirstStep = currentStep === 0;
  const currentStepData = steps[currentStep];
  const StepIcon = currentStepData?.icon;
  const stepTitle = currentStepData?.title;
  const stepSubtitle = currentStepData?.subtitle;

  const errorBanner = error ? (
    <InlineAlert
      variant="error"
      message={error}
      data-testid="entity-modal-error"
    />
  ) : null;

  const buttons = (
    <div className="flex w-full items-center justify-between">
      {totalSteps > 1 ? (
        <Button
          variant="neutral"
          icon={ChevronLeft}
          onClick={onPrevious}
          disabled={isFirstStep}
          data-testid={prevTestId}
          data-entity-action="back"
        >
          {previousLabel ?? t('buttons.back')}
        </Button>
      ) : (
        <div />
      )}

      <div className="flex items-center gap-3">
        <Button
          variant="neutral"
          onClick={onClose}
          disabled={isSubmitting}
          data-testid={cancelTestId}
          data-entity-action="cancel"
        >
          {cancelLabel ?? t('buttons.cancel')}
        </Button>

        {isLastStep && secondaryAction && (
          <Button
            variant="neutral"
            onClick={secondaryAction.onClick}
            disabled={isSubmitting || secondaryAction.disabled}
            data-testid={secondaryAction.testId}
          >
            {secondaryAction.label}
          </Button>
        )}

        {isLastStep ? (
          <Button
            variant="primary"
            icon={Check}
            loading={isSubmitting}
            onClick={onSubmit}
            disabled={isSubmitDisabled}
            data-testid={submitTestId}
            data-entity-action="next"
          >
            {submitLabel ?? t('buttons.create')}
          </Button>
        ) : (
          <Button
            variant="primary"
            icon={ChevronRight}
            iconPlacement="end"
            onClick={onNext}
            disabled={!isStepValid(currentStep)}
            data-testid={nextTestId}
            data-entity-action="next"
          >
            {nextLabel ?? t('buttons.next')}
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      maxWidth={WIDTHS[size]}
      closeOnOverlayClick={false}
      // Escape does not close it either, so a half-filled form is not lost by a
      // stray key (people press it to close a dropdown inside the form).
      closeOnEscape={false}
      closeOnCloseButton={!isSubmitting}
      data-testid={dataTestId}
      closeTestId={closeTestId}
      dockedForTour={dockedForTour}
      belowHeader={
        <>
          {/* ── Stepper (tablet/desktop) — a row of step nodes needs too much
             width to fit without crowding on a phone, so it's hidden below
             md and replaced by the compact progress bar underneath. ── */}
          {totalSteps > 1 && (
            <div className="hidden md:block px-8 py-5 border-b border-hairline">
              <div className="flex items-start justify-center mx-auto">
                {steps.map((step, index) => {
                  const isActive = index === currentStep;
                  const wasVisited = visitedSteps.has(index);
                  const isCompleted =
                    index < currentStep || (wasVisited && isStepValid(index));
                  const isClickable = isCompleted && !isActive;

                  return (
                    <React.Fragment key={index}>
                      <button
                        type="button"
                        disabled={!isClickable}
                        onClick={() => isClickable && onStepClick(index)}
                        className="flex flex-col items-center gap-2 group focus:outline-none w-[72px] flex-shrink-0"
                      >
                        <div
                          className={`w-10 h-10 rounded-full flex items-center justify-center font-semibold border-2 transition-all duration-200 ${
                            isCompleted
                              ? 'bg-primary border-primary text-white shadow-sm'
                              : isActive
                                ? 'bg-white border-primary text-primary shadow-sm'
                                : 'bg-white border-hairline text-muted'
                          } ${isClickable ? 'cursor-pointer group-hover:shadow-md group-hover:scale-105' : 'cursor-default'}`}
                        >
                          {isCompleted && !isActive ? (
                            <Check className="w-4 h-4" />
                          ) : (
                            <span className="text-[14px]">{index + 1}</span>
                          )}
                        </div>
                        <span
                          className={`text-[11px] font-medium text-center leading-tight transition-colors ${
                            isActive
                              ? 'text-primary'
                              : isCompleted
                                ? isClickable
                                  ? 'text-ink group-hover:text-primary'
                                  : 'text-ink'
                                : 'text-muted'
                          }`}
                        >
                          {step.label}
                        </span>
                      </button>

                      {index < totalSteps - 1 && (
                        <div className="w-16 flex-shrink-0 mx-2 mt-5">
                          <div
                            className={`h-[2px] rounded-full transition-all duration-300 ${
                              index < currentStep ? 'bg-primary' : 'bg-hairline'
                            }`}
                          />
                        </div>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── Step progress (mobile) ── */}
          {totalSteps > 1 && (
            <div className="md:hidden px-6 py-4 border-b border-hairline">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[12px] font-medium text-muted flex-shrink-0">
                  {t('common.stepOf', {
                    current: currentStep + 1,
                    total: totalSteps,
                  })}
                </span>
                <span className="text-[12px] font-semibold text-primary truncate min-w-0">
                  {stepTitle}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-hairline overflow-hidden">
                <div
                  className="h-full bg-primary rounded-full transition-all duration-300"
                  style={{
                    width: `${((currentStep + 1) / totalSteps) * 100}%`,
                  }}
                />
              </div>
            </div>
          )}
        </>
      }
      footer={
        hideFooter ? undefined : (
          <div className="flex w-full flex-col gap-3">
            {errorBanner}
            {buttons}
          </div>
        )
      }
    >
      <AnimatePresence mode="wait">
        <motion.div
          key={currentStep}
          // The step on screen, which the guided tour's card follows while
          // someone fills the window in (SPEED-2095).
          data-entity-step={currentStep}
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -20 }}
          transition={{ duration: 0.2 }}
        >
          {/* Step context header */}
          {currentStepData && StepIcon && (
            <div className="flex items-center gap-3 mb-5 pb-5 border-b border-hairline">
              <div className="w-9 h-9 rounded-[8px] bg-primary/10 flex items-center justify-center flex-shrink-0">
                <StepIcon className="w-[18px] h-[18px] text-primary" />
              </div>
              <div>
                <p className="text-[14px] font-semibold text-ink leading-5">
                  {stepTitle}
                </p>
                <p className="text-[12px] text-muted leading-4 mt-0.5">
                  {stepSubtitle}
                </p>
              </div>
            </div>
          )}

          {children}
        </motion.div>
      </AnimatePresence>
      {hideFooter && errorBanner && <div className="mt-4">{errorBanner}</div>}
    </Modal>
  );
};
