import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { MoreHorizontal, type LucideIcon } from 'lucide-react';
import Button from '@/common/components/ui/Button';

export interface CardActionItem {
  key: string;
  label: string;
  icon?: LucideIcon;
  onClick: () => void;
  disabled?: boolean;
  /** A destructive action: shown last, in red, after a divider. */
  danger?: boolean;
  testId?: string;
}

interface CardActionMenuProps {
  items: CardActionItem[];
  /** Names the "..." button. Defaults to "More actions". */
  label?: string;
  /** Lets the card lift itself above its neighbours while the menu is open. */
  onOpenChange?: (open: boolean) => void;
  'data-testid'?: string;
}

/**
 * How every card offers the actions that are not its main button. Two or more
 * go in a "..." menu, destructive ones last and in red. A single action is a
 * visible button instead, since a menu with one item only adds a click.
 */
export default function CardActionMenu({
  items,
  label,
  onOpenChange,
  'data-testid': dataTestId,
}: CardActionMenuProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const buttonLabel = label ?? t('common.moreActions');

  const ordered = useMemo(
    () => [
      ...items.filter((item) => !item.danger),
      ...items.filter((item) => item.danger),
    ],
    [items]
  );
  const firstDanger = ordered.findIndex((item) => item.danger);
  const hasDivider = firstDanger > 0;

  useEffect(() => {
    onOpenChange?.(open);
  }, [open, onOpenChange]);

  const focusTrigger = useCallback(() => {
    wrapperRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
  }, []);

  const menuItems = useCallback(
    () =>
      Array.from(
        wrapperRef.current?.querySelectorAll<HTMLButtonElement>(
          '[role="menuitem"]:not(:disabled)'
        ) ?? []
      ),
    []
  );

  useEffect(() => {
    if (!open) return;
    menuItems()[0]?.focus();
    const onMouseDown = (event: globalThis.MouseEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      focusTrigger();
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, focusTrigger, menuItems]);

  if (ordered.length === 0) return null;

  // One action does not need a menu: show it as a button, named and with a tooltip.
  if (ordered.length === 1) {
    const [only] = ordered;
    return (
      <Button
        variant="neutral"
        icon={only.icon}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          only.onClick();
        }}
        disabled={only.disabled}
        className="flex-shrink-0"
        title={only.label}
        aria-label={only.label}
        data-testid={only.testId}
      >
        {only.icon ? undefined : only.label}
      </Button>
    );
  }

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const enabled = menuItems();
    const index = enabled.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      enabled[(index + 1) % enabled.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      enabled[(index - 1 + enabled.length) % enabled.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      enabled[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      enabled[enabled.length - 1]?.focus();
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  };

  const choose = (event: MouseEvent, item: CardActionItem) => {
    event.stopPropagation();
    setOpen(false);
    item.onClick();
  };

  return (
    <div
      className="relative"
      data-action-menu
      data-testid={dataTestId}
      ref={wrapperRef}
    >
      <Button
        variant="neutral"
        icon={MoreHorizontal}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((value) => !value);
        }}
        className="flex-shrink-0"
        title={buttonLabel}
        aria-label={buttonLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
      />
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={buttonLabel}
          onKeyDown={onMenuKeyDown}
          className="absolute right-0 bottom-[42px] z-10 min-w-[180px] bg-white border border-tremor-border rounded-[10px] shadow-lg py-1"
        >
          {ordered.map((item, index) => {
            const Icon = item.icon;
            return (
              <div key={item.key} role="none">
                {hasDivider && index === firstDanger && (
                  <div
                    role="separator"
                    className="h-px bg-tremor-border mx-2 my-1"
                  />
                )}
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  disabled={item.disabled}
                  onClick={(event) => choose(event, item)}
                  data-testid={item.testId}
                  className={`flex items-center gap-2.5 w-full px-4 py-2 text-[13px] text-left whitespace-nowrap transition-colors focus:outline-none disabled:opacity-40 disabled:cursor-not-allowed ${
                    item.danger
                      ? 'text-danger hover:bg-danger/10 focus:bg-danger/10'
                      : 'text-ink hover:bg-gray-50 focus:bg-gray-50'
                  }`}
                >
                  {Icon && (
                    <Icon
                      className={`w-4 h-4 shrink-0 ${item.danger ? '' : 'text-primary'}`}
                      aria-hidden="true"
                    />
                  )}
                  {item.label}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
