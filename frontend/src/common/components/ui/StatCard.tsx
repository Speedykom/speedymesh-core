import type { ReactNode, ElementType, CSSProperties } from 'react';
import { motion } from 'framer-motion';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

/**
 * Emphasis for a card whose number needs to be read as good, worrying or bad.
 * `default` is the plain white card. `positive` tints the whole card and its
 * border in the brand green; `warning` and `danger` keep the white card and add
 * a thick amber or red top border. Has no effect on the `bar` variant, which
 * already carries its own coloured left border.
 */
export type StatCardTone =
  | 'default'
  | 'positive'
  | 'warning'
  | 'danger'
  | 'amber'
  | 'rose';

const TONE_SURFACE: Record<StatCardTone, string> = {
  default: 'bg-white border-hairline',
  positive: 'bg-primary-50 border-primary/40',
  warning: 'bg-white border-hairline border-t-[3px] border-t-warning',
  danger: 'bg-white border-hairline border-t-[3px] border-t-danger',
  // The design review's own tints: a pale amber card with an amber top line
  // (denials) and a pale rose card with a rose top line (cost).
  amber:
    'bg-warning-surface border-hairline border-t-[3px] border-t-warning-accent',
  rose: 'bg-cost-surface border-hairline border-t-[3px] border-t-cost-accent',
};

interface BaseProps {
  label: string;
  loading?: boolean;
  className?: string;
  /** Optional navigation target. When set, the card becomes a focusable, keyboard-activatable link. */
  href?: string;
  /** Optional explanatory text shown below the card label. */
  hint?: ReactNode;
  /** Card emphasis. Defaults to `default`, which renders exactly as before. */
  tone?: StatCardTone;
}

interface IconVariantProps extends BaseProps {
  value: ReactNode;
  icon: ElementType;
  /** Tailwind bg + text color pair applied to the icon, e.g. "bg-primary/10 text-primary". */
  accent: string;
  /** 'row' (default): icon + value + label in a line. 'hero': bigger number, icon in a square. */
  variant?: 'row' | 'hero';
}

interface BarVariantProps extends BaseProps {
  value: ReactNode;
  /** no icon, label + value in a row with a colored left border. */
  variant: 'bar';
  /** Raw CSS color for the left border, e.g. "#ef4444". */
  borderColor?: string;
}

type StatCardProps = IconVariantProps | BarVariantProps;

const Skeleton = ({ className }: { className: string }) => (
  <span
    className={`inline-block animate-pulse rounded bg-gray-200 ${className}`}
  />
);

const hoverAnimation = { y: -3, transition: { duration: 0.2 } };

const MotionLink = motion(Link);

const linkFocusStyles =
  'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';

/** Small persistent affordance signalling a card leads somewhere, shown at rest (not just on hover). */
const LinkAffordance = () => (
  <ChevronRight className="absolute top-3 right-3 w-4 h-4 text-gray-300" />
);

/** Renders a focusable/keyboard-activatable link when `href` is set, or a plain motion div otherwise. All cards keep the hover lift. */
function CardShell({
  href,
  className,
  style,
  children,
}: {
  href?: string;
  className: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  if (href) {
    return (
      <MotionLink
        href={href}
        whileHover={hoverAnimation}
        className={`relative ${className} ${linkFocusStyles}`}
        style={style}
      >
        {children}
        <LinkAffordance />
      </MotionLink>
    );
  }

  return (
    <motion.div whileHover={hoverAnimation} className={className} style={style}>
      {children}
    </motion.div>
  );
}

export function StatCard(props: StatCardProps) {
  const {
    label,
    loading = false,
    className = '',
    href,
    hint,
    tone = 'default',
  } = props;

  if (props.variant === 'bar') {
    return (
      <CardShell
        href={href}
        className={`flex items-center justify-between gap-3 p-4 rounded-lg border border-hairline ${href ? 'pr-9' : ''} ${className}`}
        style={{
          borderLeftWidth: '4px',
          borderLeftColor: props.borderColor,
        }}
      >
        <span className="text-[13px] text-gray-500 truncate min-w-0">
          {label}
        </span>
        {loading ? (
          <Skeleton className="h-6 w-10 flex-shrink-0" />
        ) : (
          <span className="text-[22px] font-normal text-gray-900 leading-none flex-shrink-0">
            {props.value}
          </span>
        )}
      </CardShell>
    );
  }

  const { icon: Icon, accent, variant = 'row' } = props;

  if (variant === 'hero') {
    return (
      <CardShell
        href={href}
        className={`rounded-xl border ${TONE_SURFACE[tone]} shadow-sm px-5 py-4 ${className}`}
      >
        <div
          className={`w-8 h-8 rounded-lg flex items-center justify-center mb-3 ${accent}`}
        >
          <Icon className="w-4 h-4" />
        </div>
        {loading ? (
          <Skeleton className="h-6 w-14 mb-1.5" />
        ) : (
          <p className="text-[22px] font-semibold text-gray-900 leading-none tracking-tight">
            {props.value}
          </p>
        )}
        <p className="text-[12px] text-gray-500 mt-1.5">{label}</p>
        {hint && <p className="text-[11px] text-gray-400 mt-1">{hint}</p>}
      </CardShell>
    );
  }

  return (
    <CardShell
      href={href}
      className={`rounded-xl border ${TONE_SURFACE[tone]} shadow-sm px-5 py-4 flex items-center gap-4 ${className}`}
    >
      <div
        className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${accent}`}
      >
        <Icon className="w-[18px] h-[18px]" />
      </div>
      <div className="min-w-0">
        {loading ? (
          <Skeleton className="h-5 w-12 mb-1" />
        ) : (
          <p className="text-xl font-semibold text-gray-900 leading-none truncate">
            {props.value}
          </p>
        )}
        <p className="text-xs text-gray-500 mt-0.5">{label}</p>
        {hint && <p className="text-[11px] text-gray-400 mt-1">{hint}</p>}
      </div>
    </CardShell>
  );
}
