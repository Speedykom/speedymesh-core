import Image from 'next/image';
import { useTranslation } from 'react-i18next';
import { branding } from '@/common/config/branding';

/** Full branded spinner — no background, just the animation. */
export const PageLoader = () => {
  const { t } = useTranslation();

  return (
    <div className="flex items-center justify-center">
      <div className="relative flex items-center justify-center w-20 h-20">
        {/* Slow outer ring */}
        <div
          className="absolute inset-0 rounded-full animate-spin"
          style={{
            animationDuration: '2.4s',
            border: '2px solid transparent',
            borderTopColor: 'rgb(var(--color-primary-700))',
            borderRightColor: 'rgb(var(--color-primary-400))',
          }}
        />
        {/* Fast inner ring — counter-rotating */}
        <div
          className="absolute inset-2 rounded-full animate-spin"
          style={{
            animationDuration: '1.2s',
            animationDirection: 'reverse',
            border: '2px solid transparent',
            borderTopColor: 'rgb(var(--color-primary-400))',
            borderLeftColor: 'rgb(var(--color-primary-700))',
          }}
        />
        {/* Deployment logo */}
        <Image
          src={branding.logos.loader}
          alt={t('shared.logoAlt', { appName: branding.appName })}
          width={28}
          height={28}
          className="relative object-contain"
        />
      </div>
    </div>
  );
};

interface InlineLoaderProps {
  label?: string;
}

/** Small inline spinner for within-component loading (dropdowns, sections, etc.) */
export const InlineLoader = ({ label }: InlineLoaderProps = {}) => {
  const { t } = useTranslation();

  return (
    <div className="flex items-center gap-2 py-1">
      <div
        className="w-4 h-4 rounded-full animate-spin flex-shrink-0"
        style={{
          border: '2px solid transparent',
          borderTopColor: 'rgb(var(--color-primary-700))',
          borderRightColor: 'rgb(var(--color-primary-400))',
        }}
      />
      <span className="text-sm text-gray-400">
        {label ?? t('shared.loading')}
      </span>
    </div>
  );
};
