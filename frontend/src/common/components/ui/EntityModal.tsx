import React, { ReactNode } from 'react';
import ReactDom from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, ChevronRight, Check, X, Loader2 } from 'lucide-react';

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
  children,
  'data-testid': dataTestId,
  closeTestId,
  prevTestId,
  nextTestId,
  cancelTestId,
  submitTestId,
}: EntityModalProps) => {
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
        className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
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
          <button
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors"
            data-testid={closeTestId}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ── Stepper ── */}
        {totalSteps > 1 && (
          <div className="px-8 py-5 border-b border-[#EBE6E8]">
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
                              : 'bg-white border-[#EBE6E8] text-[#717171]'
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
                                ? 'text-[#0B0B0B] group-hover:text-primary'
                                : 'text-[#0B0B0B]'
                              : 'text-[#717171]'
                        }`}
                      >
                        {step.label}
                      </span>
                    </button>

                    {index < totalSteps - 1 && (
                      <div className="w-16 flex-shrink-0 mx-2 mt-5">
                        <div
                          className={`h-[2px] rounded-full transition-all duration-300 ${
                            index < currentStep ? 'bg-primary' : 'bg-[#EBE6E8]'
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
                <div className="flex items-center gap-3 mb-5 pb-5 border-b border-[#EBE6E8]">
                  <div className="w-9 h-9 rounded-[8px] bg-primary/10 flex items-center justify-center flex-shrink-0">
                    <StepIcon className="w-[18px] h-[18px] text-primary" />
                  </div>
                  <div>
                    <p className="text-[14px] font-semibold text-[#0B0B0B] leading-5">
                      {stepTitle}
                    </p>
                    <p className="text-[12px] text-[#717171] leading-4 mt-0.5">
                      {stepSubtitle}
                    </p>
                  </div>
                </div>
              )}

              {children}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* ── Footer ── */}
        {!hideFooter && (
          <div className="flex items-center justify-between px-6 py-4 border-t border-[#EBE6E8] bg-white">
            {totalSteps > 1 ? (
              <button
                onClick={onPrevious}
                disabled={isFirstStep}
                className="flex items-center gap-1.5 h-[34px] px-4 border border-[#EBE6E8] hover:bg-gray-50 text-[#717171] disabled:opacity-40 disabled:cursor-not-allowed rounded-[6px] text-[13px] font-medium transition-colors"
                data-testid={prevTestId}
              >
                <ChevronLeft className="w-4 h-4" />
                {previousLabel}
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-3">
              <button
                onClick={onClose}
                className="h-[34px] px-4 text-[13px] text-[#717171] hover:text-[#0B0B0B] transition-colors"
                data-testid={cancelTestId}
              >
                {cancelLabel}
              </button>

              {isLastStep ? (
                <button
                  onClick={onSubmit}
                  disabled={isSubmitDisabled || isSubmitting}
                  className="flex items-center gap-1.5 h-[34px] px-5 bg-primary hover:bg-primary-hover disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-[6px] text-[13px] font-medium transition-colors"
                  data-testid={submitTestId}
                >
                  {isSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Check className="w-4 h-4" />
                  )}
                  {submitLabel}
                </button>
              ) : (
                <button
                  onClick={onNext}
                  disabled={!isStepValid(currentStep)}
                  className="flex items-center gap-1.5 h-[34px] px-5 bg-primary hover:bg-primary-hover disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-[6px] text-[13px] font-medium transition-colors"
                  data-testid={nextTestId}
                >
                  {nextLabel}
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        )}
      </motion.div>
    </div>,
    document.body
  );
};
