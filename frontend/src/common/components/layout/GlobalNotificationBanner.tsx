import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from 'react';
import { CheckCircle2, XCircle, Info, AlertTriangle, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  subscribeGlobalNotification,
  getGlobalNotifications,
  dismissGlobalNotification,
  MAX_VISIBLE_NOTIFICATIONS,
  type GlobalNotificationState,
  type GlobalNotificationVariant,
} from '@/common/utils/globalNotificationStore';
import { useTranslation } from 'react-i18next';

// A stable reference — useSyncExternalStore warns if the server snapshot
// getter returns a new array identity on every call.
const EMPTY_NOTIFICATIONS: GlobalNotificationState[] = [];
const getServerSnapshot = (): GlobalNotificationState[] => EMPTY_NOTIFICATIONS;

// How long the exit animation gets to play before the item is actually
// dropped from the store — must match the CSS transition duration below.
const EXIT_ANIMATION_MS = 200;

const TONES: Record<
  GlobalNotificationVariant,
  { icon: LucideIcon; badge: string; iconColor: string; glow: string }
> = {
  success: {
    icon: CheckCircle2,
    badge: 'bg-green-50',
    iconColor: 'text-green-600',
    glow: 'rgba(22,163,74,0.18)',
  },
  error: {
    icon: XCircle,
    badge: 'bg-red-50',
    iconColor: 'text-red-600',
    glow: 'rgba(220,38,38,0.18)',
  },
  warning: {
    icon: AlertTriangle,
    badge: 'bg-amber-50',
    iconColor: 'text-amber-600',
    glow: 'rgba(217,119,6,0.18)',
  },
  info: {
    icon: Info,
    badge: 'bg-blue-50',
    iconColor: 'text-blue-600',
    glow: 'rgba(37,99,235,0.18)',
  },
};

interface NotificationCardProps {
  entry: GlobalNotificationState;
  index: number;
  isFront: boolean;
  isLeaving: boolean;
  onDismiss: (id: string) => void;
}

function NotificationCard({
  entry,
  index,
  isFront,
  isLeaving,
  onDismiss,
}: NotificationCardProps) {
  const { t } = useTranslation();
  const [entered, setEntered] = useState(false);
  const tone = TONES[entry.variant];
  const Icon = tone.icon;

  useEffect(() => {
    const frame = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div
      role={entry.variant === 'error' ? 'alert' : 'status'}
      data-testid={isFront ? 'global-notification-banner' : undefined}
      className={[
        'global-notification-card absolute bottom-0 right-0 w-[340px] flex items-start gap-3 rounded-[12px] bg-white border border-tremor-border p-3.5 pb-4 text-[13.5px] leading-[1.45]',
        entered && !isLeaving ? 'global-notification-card--settled' : '',
        isLeaving ? 'global-notification-card--leaving' : '',
      ].join(' ')}
      style={
        {
          '--gn-i': index,
          '--gn-glow': tone.glow,
          zIndex: 20 - index,
          pointerEvents: isFront ? 'auto' : 'none',
        } as CSSProperties
      }
    >
      <div
        className={`flex items-center justify-center w-7 h-7 rounded-[9px] shrink-0 ${tone.badge} ${tone.iconColor}`}
      >
        <Icon
          className={
            entry.variant === 'success'
              ? 'w-[15px] h-[15px] global-notification-check'
              : 'w-[15px] h-[15px]'
          }
        />
      </div>
      {/* min-w-0 lets the text shrink inside the card, and anywhere-wrapping
          breaks a long unbroken string (a support code) onto the next line, so
          the dismiss button below can never be pushed out of the card. A div,
          because the message can be a block element, which a p can't hold. */}
      <div className="min-w-0 flex-1 pt-0.5 text-tremor-content-strong [overflow-wrap:anywhere]">
        {entry.message}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(entry.id)}
        aria-label={t('shared.dismiss')}
        className="shrink-0 w-[22px] h-[22px] rounded-[6px] flex items-center justify-center text-tremor-content-subtle hover:bg-tremor-background-muted hover:text-tremor-content-strong hover:rotate-90 transition-all duration-150"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

/**
 * Reports global success/error/warning/info feedback (e.g. reportApiFailure, a
 * create-flow result) that can happen while a modal is open, so unlike every
 * other inline alert in the app, this one is pinned above the modal layer
 * (EntityModal is z-[10000]) instead of living in the normal page flow.
 *
 * Renders as a stack (newest in front, up to 3 deep) tucked in the bottom-right
 * corner rather than a single full-width strip, so it never dominates the
 * screen and several notifications firing close together don't just replace
 * one another.
 */
// success/info/error all fade on their own; warning may need the user to
// actually act on it, so that one stays until dismissed by hand.
const AUTO_DISMISS_VARIANTS = new Set<GlobalNotificationVariant>([
  'success',
  'info',
  'error',
]);
const AUTO_DISMISS_MS = 4000;

export default function GlobalNotificationBanner() {
  const items = useSyncExternalStore(
    subscribeGlobalNotification,
    getGlobalNotifications,
    getServerSnapshot
  );
  const [leavingIds, setLeavingIds] = useState<Set<string>>(new Set());
  const autoDismissTimers = useRef<Map<string, number>>(new Map());

  const handleDismiss = (id: string) => {
    const timer = autoDismissTimers.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      autoDismissTimers.current.delete(id);
    }
    setLeavingIds((prev) => new Set(prev).add(id));
    window.setTimeout(() => {
      dismissGlobalNotification(id);
      setLeavingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }, EXIT_ANIMATION_MS);
  };

  // Only the front card can be read or clicked (the ones behind it are
  // faded with pointer events off), so only the front card runs a timer. A
  // card pushed back by a newer one loses its timer and gets a fresh one when
  // it returns to the front — otherwise it could expire without ever having
  // been readable. This also clears timers for anything no longer queued
  // (e.g. after clearGlobalNotification), so a stale timer can't fire later.
  useEffect(() => {
    const timers = autoDismissTimers.current;
    const front = items[0];
    timers.forEach((timer, id) => {
      if (id !== front?.id) {
        window.clearTimeout(timer);
        timers.delete(id);
      }
    });
    if (
      !front ||
      front.sticky ||
      !AUTO_DISMISS_VARIANTS.has(front.variant) ||
      leavingIds.has(front.id) ||
      timers.has(front.id)
    ) {
      return;
    }
    timers.set(
      front.id,
      window.setTimeout(() => handleDismiss(front.id), AUTO_DISMISS_MS)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, leavingIds]);

  if (items.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[10001] w-[340px] h-0">
      {items.slice(0, MAX_VISIBLE_NOTIFICATIONS).map((entry, index) => (
        <NotificationCard
          key={entry.id}
          entry={entry}
          index={index}
          isFront={index === 0}
          isLeaving={leavingIds.has(entry.id)}
          onDismiss={handleDismiss}
        />
      ))}
    </div>
  );
}
