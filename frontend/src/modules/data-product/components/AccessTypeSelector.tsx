import React, { useRef } from 'react';
import { Globe, Lock, Users, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  ACCESS_TYPES,
  accessTypeOption,
  stepAccessType,
  widensAccess,
  type AccessType,
} from '../utils/access-type';

// Widest first, the order users know from the filters and the cards.
const ORDER: AccessType[] = ['public', 'teamonly', 'private'];

const ICONS: Record<AccessType, LucideIcon> = {
  private: Lock,
  teamonly: Users,
  public: Globe,
};

// The same colors as the access type badges on the cards and the product page:
// green public, blue team only, gray private (never red, red reads as a problem).
// Whole class names, so Tailwind sees them.
const COLORS: Record<
  AccessType,
  { selected: string; hover: string; icon: string; label: string }
> = {
  public: {
    selected: 'bg-green-50 border-green-500',
    hover: 'hover:border-green-300',
    icon: 'text-green-600',
    label: 'text-green-700',
  },
  teamonly: {
    selected: 'bg-blue-50 border-blue-500',
    hover: 'hover:border-blue-300',
    icon: 'text-blue-600',
    label: 'text-blue-700',
  },
  private: {
    selected: 'bg-gray-100 border-gray-400',
    hover: 'hover:border-gray-300',
    icon: 'text-gray-600',
    label: 'text-gray-800',
  },
};

interface AccessTypeSelectorProps {
  /** The product's access type as saved. Decides which options are still open. */
  current: AccessType | null;
  /** The access type picked in the form. */
  value: string;
  onChange: (value: AccessType) => void;
}

/**
 * The access type of a data product, one card per type with who can see it.
 * A type the product can no longer take stays on screen, greyed out with the
 * reason, so nobody wonders where it went. Widening the access cannot be
 * undone, and the page says so before the user saves.
 */
const AccessTypeSelector: React.FC<AccessTypeSelectorProps> = ({
  current,
  value,
  onChange,
}) => {
  const { t } = useTranslation();

  const labels: Record<AccessType, string> = {
    private: t('dataProduct.list.private'),
    teamonly: t('dataProduct.list.teamOnly'),
    public: t('dataProduct.list.public'),
  };
  const explanations: Record<AccessType, string> = {
    private: t('dataProduct.edit.accessType.options.private'),
    teamonly: t('dataProduct.edit.accessType.options.teamOnly'),
    public: t('dataProduct.edit.accessType.options.public'),
  };
  const reasons: Record<string, string> = {
    'dataProduct.edit.accessType.reason.fromPublic': t(
      'dataProduct.edit.accessType.reason.fromPublic'
    ),
    'dataProduct.edit.accessType.reason.fromTeamOnly': t(
      'dataProduct.edit.accessType.reason.fromTeamOnly'
    ),
  };

  const picked = ORDER.find((type) => type === value) ?? null;
  const willWiden = widensAccess(current, picked);

  const isOpen = (type: AccessType) =>
    accessTypeOption(current, type).available;
  // One tab stop for the whole group, on the picked card (or the first open one),
  // and the arrow keys move between the open cards, like native radio buttons.
  const tabStop = picked ?? ORDER.find(isOpen) ?? null;
  const cards = useRef<Partial<Record<AccessType, HTMLButtonElement | null>>>(
    {}
  );

  const handleKeyDown = (event: React.KeyboardEvent) => {
    const step =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? -1
          : null;
    if (step === null) return;
    event.preventDefault();
    const next = stepAccessType(ORDER, picked, step, isOpen);
    if (!next || next === picked) return;
    onChange(next);
    cards.current[next]?.focus();
  };

  return (
    <div>
      <div
        role="radiogroup"
        aria-label={t('dataProduct.add.accessType')}
        onKeyDown={handleKeyDown}
        className="grid grid-cols-1 sm:grid-cols-3 gap-2"
      >
        {ORDER.map((type) => {
          const option = accessTypeOption(current, type);
          const isSelected = picked === type;
          const isCurrent = current === type;
          const Icon = ICONS[type];
          const colors = COLORS[type];
          return (
            <button
              key={type}
              ref={(node) => {
                cards.current[type] = node;
              }}
              type="button"
              role="radio"
              aria-checked={isSelected}
              aria-disabled={!option.available}
              tabIndex={tabStop === type ? 0 : -1}
              disabled={!option.available && !isSelected}
              onClick={() => option.available && onChange(type)}
              data-testid={`dp-edit-access-${type}`}
              className={`text-left rounded-[10px] border p-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                isSelected
                  ? colors.selected
                  : option.available
                    ? `bg-white border-hairline ${colors.hover}`
                    : 'bg-gray-50 border-hairline opacity-70 cursor-not-allowed'
              }`}
            >
              <span className="flex items-center gap-2">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    option.available || isSelected ? colors.icon : 'text-muted'
                  }`}
                />
                <span
                  className={`text-[13px] font-medium ${
                    isSelected ? colors.label : 'text-ink'
                  }`}
                >
                  {labels[type]}
                </span>
                {isCurrent && (
                  <span
                    className={`ml-auto rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${ACCESS_TYPES[type].badgeClass}`}
                  >
                    {t('dataProduct.edit.accessType.current')}
                  </span>
                )}
              </span>
              <span className="mt-1.5 block text-[12px] leading-snug text-muted">
                {explanations[type]}
              </span>
              {!option.available && (
                <span className="mt-1.5 block text-[12px] leading-snug italic text-gray-500">
                  {reasons[option.reasonKey]}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {current === 'public' && (
        <p className="mt-2 text-[12px] leading-snug text-gray-600">
          {t('dataProduct.edit.accessType.permanentNote')}
        </p>
      )}
      {willWiden && (
        <p
          role="note"
          data-testid="dp-edit-access-widen-notice"
          className="mt-2 rounded-[8px] border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] leading-snug text-amber-800"
        >
          {t('dataProduct.edit.accessType.widenNotice')}
        </p>
      )}
    </div>
  );
};

export default AccessTypeSelector;
