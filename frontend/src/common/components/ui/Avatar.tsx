import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getAvatarColor, getInitials } from '@/common/utils/avatar';

export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

interface AvatarProps {
  name?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  imageSrc?: string | null;
  size?: AvatarSize;
  className?: string;
  alt?: string;
}

const SIZE_CLASSES: Record<AvatarSize, string> = {
  xs: 'w-7 h-7 text-xs',
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-12 h-12 text-base',
  xl: 'w-24 h-24 text-2xl',
};

export function Avatar({
  name,
  firstName,
  lastName,
  imageSrc,
  size = 'md',
  className = '',
  alt,
}: AvatarProps) {
  const { t } = useTranslation();
  const [imageFailed, setImageFailed] = useState(false);

  // firstName+lastName wins when present so the color seed is the full
  // name, not a fragment — a bare `name` (e.g. first name only) would hash
  // to a different color than the same person's full name elsewhere.
  const displayName = [firstName, lastName].filter(Boolean).join(' ') || name;
  const initials =
    firstName || lastName
      ? getInitials(firstName, lastName)
      : getInitials(displayName);
  const showImage = Boolean(imageSrc) && !imageFailed;

  return (
    <div
      className={`relative flex items-center justify-center shrink-0 rounded-full overflow-hidden font-medium ${SIZE_CLASSES[size]} ${showImage ? '' : getAvatarColor(displayName || 'avatar')} ${className}`}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageSrc as string}
          alt={alt || displayName || t('shared.avatarAlt')}
          className="w-full h-full object-cover"
          onError={() => setImageFailed(true)}
        />
      ) : (
        <span>{initials}</span>
      )}
    </div>
  );
}
