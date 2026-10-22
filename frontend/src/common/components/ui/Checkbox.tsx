import { useEffect, useRef, type InputHTMLAttributes } from 'react';
import { Check, Minus } from 'lucide-react';
import { cn } from '@/common/utils';

export interface CheckboxProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  /** Classes for the outer box, e.g. to align it in a table cell. */
  wrapperClassName?: string;
  /** "Some, not all": shows a dash. Use it for a select-all box over a partly selected list. */
  indeterminate?: boolean;
}

/**
 * A native checkbox in the platform's look: a rounded box that fills with the
 * primary colour and shows a white tick when checked (or a dash when only some
 * of a list is). It stays a real `<input type="checkbox">`, so labels,
 * keyboard use and form state work as usual. Give it an `aria-label` when
 * there is no visible label next to it.
 */
export default function Checkbox({
  className,
  wrapperClassName,
  indeterminate = false,
  ...props
}: CheckboxProps) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);

  return (
    <span
      className={cn('relative inline-flex h-5 w-5 shrink-0', wrapperClassName)}
    >
      <input
        ref={ref}
        type="checkbox"
        className={cn(
          'peer h-5 w-5 cursor-pointer appearance-none rounded-[6px] border border-gray-300 bg-white outline-none transition-colors',
          'hover:border-primary focus-visible:ring-2 focus-visible:ring-primary/40',
          'checked:border-primary checked:bg-primary',
          '[&:indeterminate]:border-primary [&:indeterminate]:bg-primary',
          'disabled:cursor-not-allowed disabled:opacity-50',
          className
        )}
        {...props}
      />
      <Check
        aria-hidden="true"
        strokeWidth={3}
        className="pointer-events-none absolute inset-0 m-auto h-3.5 w-3.5 text-white opacity-0 transition-opacity peer-checked:opacity-100 peer-[:indeterminate]:opacity-0"
      />
      <Minus
        aria-hidden="true"
        strokeWidth={3}
        className="pointer-events-none absolute inset-0 m-auto h-3.5 w-3.5 text-white opacity-0 transition-opacity peer-[:indeterminate]:opacity-100"
      />
    </span>
  );
}
