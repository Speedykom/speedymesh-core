import {
  forwardRef,
  useId,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '@/common/utils';

export interface InputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label?: string;
  required?: boolean;
  /** Shown below the field in red; takes priority over `hint`. */
  error?: string;
  /** Shown below the field in gray when there's no `error`. */
  hint?: string;
  /** Icon rendered inside the field's left edge (e.g. Search, Mail, Lock). */
  leadingIcon?: ReactNode;
  /** Icon rendered inside the field's right edge (e.g. a validation spinner). Ignored for `type="password"`, which uses that slot for its show/hide toggle. */
  trailingIcon?: ReactNode;
  /** Shows a counter under the field, colored amber past 80% and red at the limit. Requires `maxLength`. */
  showCharCount?: boolean;
  /** Overrides the counter's text (e.g. for a translated string). Defaults to "`count` / `max`". */
  formatCharCount?: (count: number, max: number) => ReactNode;
  className?: string;
  inputClassName?: string;
}

const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      required,
      error,
      hint,
      leadingIcon,
      trailingIcon,
      showCharCount,
      formatCharCount,
      className,
      inputClassName,
      id,
      type = 'text',
      disabled,
      maxLength,
      value,
      ...props
    },
    ref
  ) => {
    const { t } = useTranslation();
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const messageId = `${inputId}-message`;
    const [revealPassword, setRevealPassword] = useState(false);
    const isPassword = type === 'password';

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
            htmlFor={inputId}
            className="block text-[13.5px] font-medium text-gray-700 mb-1.5"
          >
            {label}
            {required && <span className="text-red-500 ml-1">*</span>}
          </label>
        )}

        <div className="relative">
          {leadingIcon && (
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none">
              {leadingIcon}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            type={isPassword && revealPassword ? 'text' : type}
            disabled={disabled}
            required={required}
            maxLength={maxLength}
            value={value}
            aria-invalid={!!error}
            aria-describedby={error || hint ? messageId : undefined}
            className={cn(
              'w-full px-3.5 py-2.5 bg-white border rounded-lg text-[14px] text-gray-900 shadow-sm outline-none transition-colors placeholder:text-gray-400',
              error
                ? 'border-red-400 focus:border-red-500 focus:ring-1 focus:ring-red-500'
                : 'border-gray-200 hover:border-gray-300 focus:border-primary focus:ring-1 focus:ring-primary',
              disabled && 'opacity-50 cursor-not-allowed bg-gray-50',
              leadingIcon && 'pl-10',
              (isPassword || trailingIcon) && 'pr-10',
              inputClassName
            )}
            {...props}
          />
          {isPassword ? (
            <button
              type="button"
              onClick={() => setRevealPassword((v) => !v)}
              disabled={disabled}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 disabled:cursor-not-allowed"
              aria-label={
                revealPassword
                  ? t('shared.hidePassword')
                  : t('shared.showPassword')
              }
            >
              {revealPassword ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          ) : (
            trailingIcon && (
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none">
                {trailingIcon}
              </span>
            )
          )}
        </div>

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

Input.displayName = 'Input';

export default Input;
