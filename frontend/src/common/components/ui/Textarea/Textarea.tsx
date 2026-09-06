import {
  forwardRef,
  useId,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';
import { cn } from '@/common/utils';

export interface TextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  required?: boolean;
  /** Shown below the field in red; takes priority over `hint`. */
  error?: string;
  /** Shown below the field in gray when there's no `error`. */
  hint?: string;
  /** Shows a counter under the field, colored amber past 80% and red at the limit. Requires `maxLength`. */
  showCharCount?: boolean;
  /** Overrides the counter's text (e.g. for a translated string). Defaults to "`count` / `max`". */
  formatCharCount?: (count: number, max: number) => ReactNode;
  className?: string;
  textareaClassName?: string;
}

const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  (
    {
      label,
      required,
      error,
      hint,
      showCharCount,
      formatCharCount,
      className,
      textareaClassName,
      id,
      disabled,
      maxLength,
      value,
      rows = 3,
      ...props
    },
    ref
  ) => {
    const generatedId = useId();
    const textareaId = id ?? generatedId;
    const messageId = `${textareaId}-message`;

    const length = typeof value === 'string' ? value.length : 0;
    const nearLimit =
      typeof maxLength === 'number' &&
      maxLength > 0 &&
      length >= maxLength * 0.8;
    const atLimit = typeof maxLength === 'number' && length >= maxLength;

    return (
      <div className={className}>
        {label && (
          <label
            htmlFor={textareaId}
            className="block text-[13.5px] font-medium text-gray-700 mb-1.5"
          >
            {label}
            {required && <span className="text-red-500 ml-1">*</span>}
          </label>
        )}

        <textarea
          ref={ref}
          id={textareaId}
          disabled={disabled}
          required={required}
          maxLength={maxLength}
          value={value}
          rows={rows}
          aria-invalid={!!error}
          aria-describedby={error || hint ? messageId : undefined}
          className={cn(
            'w-full px-3.5 py-2.5 bg-white border rounded-lg text-[14px] text-gray-900 shadow-sm outline-none transition-colors placeholder:text-gray-400 resize-none',
            error
              ? 'border-red-400 focus:border-red-500 focus:ring-1 focus:ring-red-500'
              : 'border-gray-200 hover:border-gray-300 focus:border-primary focus:ring-1 focus:ring-primary',
            disabled && 'opacity-50 cursor-not-allowed bg-gray-50',
            textareaClassName
          )}
          {...props}
        />

        {error ? (
          <p id={messageId} className="text-[12px] text-red-500 mt-1.5">
            {error}
          </p>
        ) : hint ? (
          <p id={messageId} className="text-[12px] text-gray-400 mt-1.5">
            {hint}
          </p>
        ) : null}

        {showCharCount && typeof maxLength === 'number' && (
          <p
            className={cn(
              'text-[12px] mt-1',
              atLimit
                ? 'text-red-500'
                : nearLimit
                  ? 'text-amber-500'
                  : 'text-gray-400'
            )}
          >
            {formatCharCount
              ? formatCharCount(length, maxLength)
              : `${length} / ${maxLength}`}
          </p>
        )}
      </div>
    );
  }
);

Textarea.displayName = 'Textarea';

export default Textarea;
