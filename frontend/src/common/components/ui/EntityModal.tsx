import React, { ReactNode } from 'react';
import ReactDom from 'react-dom';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, ChevronRight, Check, X } from 'lucide-react';
import Button from '@/common/components/ui/Button';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';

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
}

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
  cancelLabel = 'Cancel',
  previousLabel = 'Previous',
  nextLabel = 'Next',
  submitLabel = 'Create',
  isSubmitDisabled = false,
  isSubmitting = false,
  hideFooter = false,
  size = 'md',
  error,
  children,
  'data-testid': dataTestId,
  closeTestId,
  prevTestId,
  nextTestId,
  cancelTestId,
  submitTestId,
}: EntityModalProps) => {
  const { t } = useTranslation();
  if (!isOpen) return null;

  const totalSteps = steps.length;
  const isLastStep = currentStep === totalSteps - 1;
  const isFirstStep = currentStep === 0;
  const currentStepData = steps[currentStep];
  const StepIcon = currentStepData?.icon;
  const stepTitle = currentStepData?.title;
  const stepSubtitle = currentStepData?.subtitle;

  return ReactDom.createPortal(
    <div className="fixed inset-0 z-[10000] bg-black/50 flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.97 }}
        transition={{ duration: 0.2 }}
        className={`bg-white rounded-xl shadow-2xl w-full flex flex-col overflow-hidden ${
          size === 'lg'
            ? 'max-w-6xl max-h-[94vh]'
            : size === 'sm'
              ? 'max-w-2xl max-h-[90vh]'
              : 'max-w-4xl max-h-[90vh]'
        }`}
        data-testid={dataTestId}
      >
        {/* ── Header ── */}
        <div className="flex items-start justify-between px-6 pt-6 pb-4 border-b border-gray-200">
          <div>
            <h2 className="text-xl font-semibold text-gray-900">{title}</h2>
            {subtitle && (
              <p className="text-sm text-gray-500 mt-0.5">{subtitle}</p>
            )}
          </div>
          <Button
            variant="ghost-round"
            size="sm"
            icon={X}
            aria-label={t('buttons.close')}
            onClick={onClose}
            data-testid={closeTestId}
          />
        </div>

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
                Step {currentStep + 1} of {totalSteps}
              </span>
              <span className="text-[12px] font-semibold text-primary truncate min-w-0">
                {stepTitle}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-hairline overflow-hidden">
              <div
                className="h-full bg-primary rounded-full transition-all duration-300"
                style={{ width: `${((currentStep + 1) / totalSteps) * 100}%` }}
              />
            </div>
          </div>
        )}

        {/* ── Scrollable content ── */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <AnimatePresence mode="wait">
            <motion.div
              key={currentStep}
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
        </div>

        {error && (
          <div className="px-6 pt-3">
            <InlineAlert
              variant="error"
              message={error}
              data-testid="entity-modal-error"
            />
          </div>
        )}

        {/* ── Footer ── */}
        {!hideFooter && (
          <div className="flex items-center justify-between px-6 py-4 border-t border-hairline bg-white">
            {totalSteps > 1 ? (
              <Button
                variant="neutral"
                icon={ChevronLeft}
                onClick={onPrevious}
                disabled={isFirstStep}
                data-testid={prevTestId}
              >
                {previousLabel}
              </Button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-3">
              <Button
                variant="ghost"
                onClick={onClose}
                data-testid={cancelTestId}
              >
                {cancelLabel}
              </Button>

              {isLastStep ? (
                <Button
                  variant="primary"
                  icon={Check}
                  loading={isSubmitting}
                  onClick={onSubmit}
                  disabled={isSubmitDisabled}
                  data-testid={submitTestId}
                >
                  {submitLabel}
                </Button>
              ) : (
                <Button
                  variant="primary"
                  icon={ChevronRight}
                  iconPlacement="end"
                  onClick={onNext}
                  disabled={!isStepValid(currentStep)}
                  data-testid={nextTestId}
                >
                  {nextLabel}
                </Button>
              )}
            </div>
          </div>
        )}
      </motion.div>
    </div>,
    document.body
  );
};
