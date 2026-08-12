import type { ButtonHoverAnimation } from './types';

export const hoverAnimationClasses: Record<ButtonHoverAnimation, string> = {
  none: '',
  lift: 'hover:shadow-lg hover:-translate-y-0.5',
  scale: 'hover:scale-[1.02] active:scale-[0.98]',
  fade: 'hover:opacity-90',
};
