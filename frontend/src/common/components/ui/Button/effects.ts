import type { ButtonHoverAnimation } from './types';

export const hoverAnimationClasses: Record<ButtonHoverAnimation, string> = {
  none: '',
  lift: 'hover:shadow-lg hover:-translate-y-0.5 motion-reduce:hover:translate-y-0 motion-reduce:transition-none',
  scale:
    'hover:scale-[1.02] active:scale-[0.98] motion-reduce:hover:scale-100 motion-reduce:active:scale-100',
  fade: 'hover:opacity-90',
};
