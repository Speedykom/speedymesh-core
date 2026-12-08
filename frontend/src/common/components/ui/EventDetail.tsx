import type { ReactNode } from 'react';
import { Avatar } from '@/common/components/ui/Avatar';
import Modal from '@/common/components/ui/Modal';

// The building blocks of an event's detail popup, shared by the audit trail
// and the dataspace activity: the modal with the event's icon, its labelled
// fields, the person who acted, and a list of readable details.

// A value as long as it may be (a name with no spaces), cropped to one line with
// "…" so it never pushes the detail wider; the whole value shows on hover.
export function CroppedText({
  text,
  className = '',
}: {
  text: string;
  className?: string;
}) {
  return (
    <span className={`block min-w-0 truncate ${className}`} title={text}>
      {text}
    </span>
  );
}

export function EventDetailField({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 border-t border-hairline pt-4">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-tremor-content-subtle">
        {label}
      </span>
      <div className="min-w-0 text-[14px] text-tremor-content-strong">
        {children}
      </div>
    </div>
  );
}

// Who acted: their avatar and name, with an optional badge (their role) after it.
// An actor that is not a person (a connector, the platform) shows an icon in
// the avatar's place.
export function EventDetailActor({
  name,
  avatarName,
  icon,
  badge,
}: {
  name: string;
  /** The name the avatar's initials and color come from; none shows a blank avatar. */
  avatarName?: string;
  /** Shown instead of the avatar, in a circle of the same size. */
  icon?: ReactNode;
  badge?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-hairline pt-4">
      <div className="flex min-w-0 items-center gap-3">
        {icon ? (
          <span
            className="flex h-8 w-8 flex-none items-center justify-center rounded-full text-primary"
            style={{
              backgroundColor:
                'color-mix(in srgb, rgb(var(--color-primary)) 12%, white)',
            }}
            aria-hidden="true"
            data-testid="event-detail-actor-icon"
          >
            {icon}
          </span>
        ) : (
          <Avatar name={avatarName} size="sm" />
        )}
        <span className="truncate text-[14px] font-medium text-tremor-content-strong">
          {name}
        </span>
      </div>
      {badge}
    </div>
  );
}

export interface EventDetailEntry {
  key: string;
  label: string;
  text: string;
  /** Shown in a monospace font: an id or a code. */
  isCode?: boolean;
}

export function EventDetailList({
  entries,
  'data-testid': testId,
}: {
  entries: EventDetailEntry[];
  'data-testid'?: string;
}) {
  return (
    <dl
      className="flex flex-col gap-2 rounded-lg bg-tremor-background-muted px-4 py-3"
      data-testid={testId}
    >
      {entries.map(({ key, label, text, isCode }) => (
        <div
          key={key}
          className="flex items-start justify-between gap-4 text-[13px]"
        >
          <dt className="flex-none text-tremor-content">{label}</dt>
          <dd className="min-w-0">
            <CroppedText
              text={text}
              className={`text-right text-tremor-content-strong ${
                isCode ? 'font-mono' : ''
              }`}
            />
          </dd>
        </div>
      ))}
    </dl>
  );
}

// The skeleton shown while the rest of an event loads.
export function EventDetailSkeleton({
  'data-testid': testId,
}: {
  'data-testid'?: string;
}) {
  return (
    <div
      className="flex animate-pulse flex-col gap-4 border-t border-hairline pt-4"
      data-testid={testId}
    >
      <div className="flex items-center gap-3">
        <div className="h-9 w-9 rounded-full bg-skeleton" />
        <div className="h-3 w-1/3 rounded bg-skeleton" />
      </div>
      <div className="h-3 w-1/2 rounded bg-skeleton" />
      <div className="h-3 w-2/3 rounded bg-skeleton" />
    </div>
  );
}

// The popup itself: the event's icon on a tint of its color, its title, when
// it happened, then the caller's fields. A sentence, when given, comes first.
export function EventDetailModal({
  isOpen = true,
  onClose,
  title,
  time,
  icon,
  color,
  sentence,
  children,
  'data-testid': testId,
}: {
  isOpen?: boolean;
  onClose: () => void;
  title: string;
  /** When the event happened, already formatted. */
  time: string;
  icon: ReactNode;
  color: string;
  sentence?: string;
  children: ReactNode;
  'data-testid'?: string;
}) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="sm"
      title={title}
      subtitle={time}
      icon={
        <span
          className="flex h-10 w-10 flex-none items-center justify-center rounded-lg"
          style={{
            color,
            backgroundColor: `color-mix(in srgb, ${color} 12%, white)`,
          }}
          aria-hidden="true"
        >
          {icon}
        </span>
      }
      data-testid={testId}
    >
      {/* Each field draws a divider above it, except the first one. */}
      <div className="flex flex-col gap-4 [&>*:first-child]:border-t-0 [&>*:first-child]:pt-0">
        {sentence && (
          // A sentence keeps its lines, but a name in it with no spaces is
          // broken to fit, and a very long one is cropped after three lines.
          <p
            className="line-clamp-3 text-[14px] leading-6 text-tremor-content [overflow-wrap:anywhere]"
            title={sentence}
          >
            {sentence}
          </p>
        )}
        {children}
      </div>
    </Modal>
  );
}
