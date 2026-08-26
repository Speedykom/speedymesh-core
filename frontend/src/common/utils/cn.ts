import { type ClassValue, clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * tailwind-merge doesn't merge the tremor classes correctly, so we need to extend it with the tremor class groups
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [
        {
          text: [
            'tremor-label',
            'tremor-default',
            'tremor-title',
            'tremor-metric',
          ],
        },
      ],
      rounded: [{ rounded: ['tremor-small', 'tremor-default', 'tremor-full'] }],
      shadow: [{ shadow: ['tremor-input', 'tremor-card', 'tremor-dropdown'] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
