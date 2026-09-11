import { cva } from 'class-variance-authority';
/**
 * Button Variants
 * New variants can be added here as the project evolves
 */

export const buttonVariants = cva(
  [
    'inline-flex items-center justify-center gap-2',
    'font-medium font-sans whitespace-nowrap',
    'transition-all duration-200',
    'disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none disabled:pointer-events-none',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
    'active:brightness-90',
  ],
  {
    variants: {
      variant: {
        primary:
          'bg-primary text-white rounded-lg shadow-sm hover:bg-primary-hover hover:shadow-md',
        secondary:
          'bg-transparent text-primary border border-primary rounded-lg hover:bg-bright hover:text-primary-hover',
        outline:
          'bg-transparent text-primary border border-primary/30 rounded-lg hover:bg-primary/5 hover:border-primary/50',
        neutral:
          'bg-white text-secondary-700 border border-secondary-200 rounded-lg hover:bg-secondary-50 shadow-sm',
        ghost:
          'bg-transparent text-secondary-700 rounded-lg hover:bg-secondary-50 hover:text-secondary-900',
        danger:
          'bg-danger text-white rounded-lg shadow-sm hover:bg-danger-hover hover:shadow-md',
        warning:
          'bg-warning text-secondary-950 rounded-lg shadow-sm hover:bg-warning-hover hover:shadow-md',
        'ghost-danger':
          'bg-transparent text-danger rounded-lg hover:bg-danger/10 hover:text-danger-hover',
        'outline-danger':
          'bg-white text-danger border border-danger/30 rounded-lg hover:bg-danger/10 hover:border-danger/50',
        'ghost-round':
          'bg-transparent text-secondary-600 rounded-full hover:bg-secondary-50 hover:text-secondary-900',
        link: 'bg-transparent text-primary rounded-lg hover:bg-primary/5 hover:text-primary-hover',
      },
      size: {
        xs: 'text-xs leading-normal px-2 py-1 gap-1 [&_svg]:w-3 [&_svg]:h-3',
        sm: 'text-xs leading-normal px-3 py-1.5 gap-1.5 [&_svg]:w-3.5 [&_svg]:h-3.5',
        md: 'text-sm px-4 py-2 gap-2 [&_svg]:w-4 [&_svg]:h-4',
        lg: 'text-sm px-5 py-2.5 gap-2 [&_svg]:w-4 [&_svg]:h-4',
        xl: 'text-xl px-6 py-3 gap-3 [&_svg]:w-6 [&_svg]:h-6',
      },
      compact: {
        true: '',
        false: '',
      },
    },
    compoundVariants: [
      { compact: true, size: 'xs', class: 'p-1.5' },
      { compact: true, size: 'sm', class: 'p-2' },
      { compact: true, size: 'md', class: 'p-2.5' },
      { compact: true, size: 'lg', class: 'p-3' },
      { compact: true, size: 'xl', class: 'p-3.5' },
      { variant: 'link', class: 'px-1.5 py-0.5' },
    ],
    defaultVariants: {
      variant: 'primary',
      size: 'md',
      compact: false,
    },
  }
);
