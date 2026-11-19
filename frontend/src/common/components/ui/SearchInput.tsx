import { Loader2, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useDebounce } from '@/common/hooks/use-debounce';
import { cn } from '@/common/utils';
import { useTranslation } from 'react-i18next';

interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  debounceMs?: number;
  minChars?: number;
  showClearButton?: boolean;
  isLoading?: boolean;
  autoFocus?: boolean;
  disabled?: boolean;
  'data-testid'?: string;
  className?: string;
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  debounceMs = 300,
  minChars = 0,
  showClearButton = true,
  isLoading = false,
  autoFocus = false,
  disabled = false,
  'data-testid': dataTestId,
  className,
}: SearchInputProps) {
  const { t } = useTranslation();
  const [inputValue, setInputValue] = useState(value);
  const debouncedValue = useDebounce(inputValue, debounceMs);

  useEffect(() => {
    setInputValue(value);
  }, [value]);

  useEffect(() => {
    if (debouncedValue.length >= minChars) {
      onChange(debouncedValue);
    } else {
      // Below minChars threshold — reset the filter so results aren't stale
      onChange('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedValue, minChars]);

  const handleClear = () => {
    setInputValue('');
    onChange('');
  };

  return (
    <div className={cn('relative flex-1', className)}>
      {isLoading ? (
        <Loader2 className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 animate-spin" />
      ) : (
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
      )}
      <input
        type="text"
        value={inputValue}
        onChange={(e) => setInputValue(e.target.value)}
        placeholder={placeholder}
        autoFocus={autoFocus}
        disabled={disabled}
        data-testid={dataTestId}
        className="w-full h-10 pl-10 pr-9 rounded-lg border border-gray-200 text-sm text-gray-900 placeholder-gray-400 bg-white outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
      />
      {showClearButton && inputValue && !disabled && (
        <button
          type="button"
          onClick={handleClear}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
          aria-label={t('shared.clearSearch')}
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
