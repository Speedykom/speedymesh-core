import {
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Search } from 'lucide-react';
import { cn } from '@/common/utils';
import { InModalContext } from '../modalContext';

export interface DropdownOption<T extends string = string> {
  value: T;
  label: string;
  /** Small secondary line under the label (e.g. an email address). */
  description?: string;
  disabled?: boolean;
  /** Arbitrary trailing content (e.g. a status pill) rendered right-aligned. */
  badge?: ReactNode;
  /** Stays in the list whatever the search says (e.g. an "Other" entry). */
  pinned?: boolean;
}

// Lower-cased and without accents, so "etudes" finds "Études".
const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export interface DropdownProps<T extends string = string> {
  options: DropdownOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  placeholder?: string;
  /** Shows a search box in the panel and filters options by label/description. */
  searchable?: boolean;
  searchPlaceholder?: string;
  loading?: boolean;
  loadingMessage?: string;
  emptyMessage?: string;
  disabled?: boolean;
  className?: string;
  /** 'sm' is a tighter trigger and list for dense places like table rows. */
  size?: 'md' | 'sm';
  /** Extra classes for the open list (e.g. a width when the trigger is narrow). */
  panelClassName?: string;
  /** Draws the open list on top of the page (fixed, outside its parent) so a
   * pinned bar, a table edge or a scroll box can never cover or cut it. On by
   * default, except inside a Modal, where the list opens in the pop-up's flow
   * (the pop-up grows and its body scrolls). An explicit value always wins:
   * pass `false` to keep the list inside its parent's DOM. */
  portal?: boolean;
  'data-testid'?: string;
  ariaLabel?: string;
}

export default function Dropdown<T extends string = string>({
  options,
  value,
  onChange,
  placeholder,
  searchable = false,
  searchPlaceholder,
  loading = false,
  loadingMessage,
  emptyMessage,
  disabled = false,
  className,
  size = 'md',
  panelClassName,
  portal: portalProp,
  'data-testid': dataTestId,
  ariaLabel,
}: DropdownProps<T>) {
  const { t } = useTranslation();
  // Inside a pop-up the list opens in the flow of the pop-up (the pop-up grows
  // and its body scrolls); everywhere else it is drawn on top of the page. An
  // explicit `portal` always wins.
  const inModal = useContext(InModalContext);
  const inline = inModal && portalProp === undefined;
  const portal = portalProp ?? !inline;
  const small = size === 'sm';
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listboxId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [placement, setPlacement] = useState<'bottom' | 'top'>('bottom');
  const [coords, setCoords] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
  } | null>(null);

  const selected = useMemo(
    () => options.find((o) => o.value === value) ?? null,
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    if (!searchable || !query) return options;
    const q = fold(query);
    return options.filter(
      (o) =>
        o.pinned ||
        fold(o.label).includes(q) ||
        (o.description && fold(o.description).includes(q))
    );
  }, [options, query, searchable]);

  const close = () => {
    setOpen(false);
    setQuery('');
    setHighlightedIndex(-1);
  };

  // Flip the panel above the trigger when there isn't enough room below —
  // without this, a Dropdown near the bottom of a modal/scroll container
  // (which typically has no overflow-hidden of its own) renders its panel
  // poking out past the container's edge instead of staying inside it.
  const place = () => {
    if (inline) return;
    if (!rootRef.current || !panelRef.current) return;
    const buttonRect = rootRef.current.getBoundingClientRect();
    const panelHeight = panelRef.current.offsetHeight;
    const spaceBelow = window.innerHeight - buttonRect.bottom;
    const spaceAbove = buttonRect.top;
    const next =
      spaceBelow < panelHeight && spaceAbove > spaceBelow ? 'top' : 'bottom';
    setPlacement(next);
    if (portal) {
      setCoords({
        top: next === 'bottom' ? buttonRect.bottom + 4 : undefined,
        bottom:
          next === 'top' ? window.innerHeight - buttonRect.top + 4 : undefined,
        left: buttonRect.left,
        width: buttonRect.width,
      });
    }
  };

  useLayoutEffect(() => {
    if (!open) return;
    if (inline) {
      // Bring the whole list into view inside the pop-up's scrolling body.
      panelRef.current?.scrollIntoView({
        block: 'nearest',
        behavior: 'smooth',
      });
      return;
    }
    place();
    if (!portal) return;
    // A fixed list follows its button while the page or a box scrolls. Once
    // the button has scrolled out of the box that scrolled (or out of the
    // window), the list closes instead of floating over unrelated rows.
    const onScroll = (e: Event) => {
      const root = rootRef.current;
      if (!root) return;
      const button = root.getBoundingClientRect();
      const outside = (box: {
        top: number;
        bottom: number;
        left: number;
        right: number;
      }) =>
        button.bottom <= box.top ||
        button.top >= box.bottom ||
        button.right <= box.left ||
        button.left >= box.right;
      const scroller = e.target;
      if (
        outside({
          top: 0,
          bottom: window.innerHeight,
          left: 0,
          right: window.innerWidth,
        }) ||
        (scroller instanceof Element &&
          scroller.contains(root) &&
          outside(scroller.getBoundingClientRect()))
      ) {
        close();
        return;
      }
      place();
    };
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', place);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, filteredOptions.length, portal]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        rootRef.current &&
        !rootRef.current.contains(target) &&
        !panelRef.current?.contains(target)
      ) {
        close();
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  useEffect(() => {
    if (open && !searchable) {
      listRef.current?.focus();
    }
  }, [open, searchable]);

  useEffect(() => {
    if (!open) return;
    // Start the highlight on the selected option, or the first enabled one.
    const selectedIdx = filteredOptions.findIndex((o) => o.value === value);
    if (selectedIdx >= 0) {
      setHighlightedIndex(selectedIdx);
    } else {
      const firstEnabled = filteredOptions.findIndex((o) => !o.disabled);
      setHighlightedIndex(firstEnabled);
    }
    // Only on open/filter change — not on every `value` change while closed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, filteredOptions]);

  useEffect(() => {
    if (highlightedIndex < 0) return;
    const el = listRef.current?.querySelector(
      `[data-index="${highlightedIndex}"]`
    );
    el?.scrollIntoView({ block: 'nearest' });
  }, [highlightedIndex]);

  const moveHighlight = (delta: number) => {
    if (filteredOptions.length === 0) return;
    setHighlightedIndex((current) => {
      let next = current;
      for (let i = 0; i < filteredOptions.length; i++) {
        next = (next + delta + filteredOptions.length) % filteredOptions.length;
        if (!filteredOptions[next].disabled) return next;
      }
      return current;
    });
  };

  const selectAndClose = (v: T) => {
    onChange(v);
    close();
    rootRef.current?.querySelector('button')?.focus();
  };

  const selectHighlighted = () => {
    const option = filteredOptions[highlightedIndex];
    if (option && !option.disabled) {
      selectAndClose(option.value);
    }
  };

  const onTriggerKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (
      !open &&
      (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter')
    ) {
      e.preventDefault();
      setOpen(true);
    }
  };

  const onListKeyDown = (e: React.KeyboardEvent) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        moveHighlight(1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        moveHighlight(-1);
        break;
      case 'Home':
        e.preventDefault();
        setHighlightedIndex(filteredOptions.findIndex((o) => !o.disabled));
        break;
      case 'End':
        e.preventDefault();
        for (let i = filteredOptions.length - 1; i >= 0; i--) {
          if (!filteredOptions[i].disabled) {
            setHighlightedIndex(i);
            break;
          }
        }
        break;
      case 'Enter':
        e.preventDefault();
        selectHighlighted();
        break;
      case 'Escape':
        e.preventDefault();
        close();
        rootRef.current?.querySelector('button')?.focus();
        break;
      case 'Tab':
        close();
        break;
    }
  };

  const panel = open ? (
    <div
      ref={panelRef}
      // Lets the guided tour keep its spotlight around an open list.
      data-tour-popover=""
      style={
        portal && coords
          ? {
              position: 'fixed',
              top: coords.top,
              bottom: coords.bottom,
              left: coords.left,
              minWidth: coords.width,
              zIndex: 10100,
            }
          : undefined
      }
      className={cn(
        inline
          ? 'relative mt-1 w-full'
          : portal
            ? 'fixed'
            : 'absolute z-10 left-0 w-full',
        'border border-gray-200 rounded-xl bg-white overflow-hidden shadow-sm',
        !portal &&
          !inline &&
          (placement === 'top' ? 'bottom-full mb-1' : 'top-full mt-1'),
        panelClassName
      )}
    >
      {searchable && (
        <div className="px-3 py-2 border-b border-gray-100">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              autoFocus
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onListKeyDown}
              placeholder={searchPlaceholder ?? t('shared.searchPlaceholder')}
              className="w-full pl-9 pr-3 py-2 text-[14px] text-gray-900 placeholder-gray-400 border border-gray-200 rounded-lg outline-none focus:border-primary focus:ring-1 focus:ring-primary"
            />
          </div>
        </div>
      )}
      <ul
        ref={listRef}
        id={listboxId}
        role="listbox"
        tabIndex={searchable ? undefined : 0}
        onKeyDown={searchable ? undefined : onListKeyDown}
        aria-activedescendant={
          highlightedIndex >= 0
            ? `${listboxId}-option-${highlightedIndex}`
            : undefined
        }
        className="max-h-52 overflow-y-auto divide-y divide-gray-50 outline-none"
      >
        {loading ? (
          <li className="px-4 py-3 text-[13.5px] text-gray-500">
            {loadingMessage ?? t('shared.loading')}
          </li>
        ) : filteredOptions.length > 0 ? (
          filteredOptions.map((option, index) => (
            <li
              key={option.value}
              id={`${listboxId}-option-${index}`}
              data-index={index}
              role="option"
              aria-selected={option.value === value}
              aria-disabled={option.disabled}
              onMouseEnter={() => setHighlightedIndex(index)}
              onClick={() => {
                if (!option.disabled) {
                  selectAndClose(option.value);
                }
              }}
              className={cn(
                small ? 'px-3 py-2' : 'px-4 py-3',
                'cursor-pointer transition-colors',
                option.disabled && 'opacity-50 cursor-not-allowed',
                !option.disabled && index === highlightedIndex && 'bg-gray-50',
                option.value === value && 'bg-primary-50'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={cn(
                    small ? 'text-[13px] truncate' : 'text-[13.5px] truncate',
                    option.value === value
                      ? 'text-primary font-medium'
                      : 'text-gray-900'
                  )}
                >
                  {option.label}
                </span>
                {option.badge}
              </div>
              {option.description && (
                <div className="text-[12px] text-gray-400 mt-0.5">
                  {option.description}
                </div>
              )}
            </li>
          ))
        ) : (
          <li className="px-4 py-3 text-[13.5px] text-gray-500">
            {emptyMessage ?? t('shared.noOptions')}
          </li>
        )}
      </ul>
    </div>
  ) : null;

  return (
    <div
      ref={rootRef}
      className={cn('relative', className)}
      data-testid={dataTestId}
      // Whether something is chosen, so a guided walkthrough can tell a
      // required choice has been made.
      data-has-value={selected ? 'true' : 'false'}
    >
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label={ariaLabel}
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={onTriggerKeyDown}
        className={cn(
          'w-full flex items-center justify-between bg-white border border-gray-200 rounded-lg shadow-sm outline-none transition-colors',
          small
            ? 'px-2.5 py-1.5 text-[13px] gap-1.5'
            : 'px-3.5 py-2.5 text-[14px]',
          disabled
            ? 'opacity-60 cursor-not-allowed'
            : 'hover:border-gray-300 focus:border-primary focus:ring-1 focus:ring-primary'
        )}
      >
        <span
          className={cn(
            'truncate',
            selected ? 'text-gray-900' : 'text-gray-400'
          )}
        >
          {selected ? selected.label : (placeholder ?? t('shared.select'))}
        </span>
        <ChevronDown
          className={cn(
            'w-4 h-4 text-gray-400 shrink-0 transition-transform',
            open && 'rotate-180'
          )}
        />
      </button>

      {portal && panel ? createPortal(panel, document.body) : panel}
    </div>
  );
}
