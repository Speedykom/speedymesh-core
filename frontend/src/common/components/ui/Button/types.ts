import type {
  ButtonHTMLAttributes,
  ComponentType,
  ReactNode,
  SVGProps,
} from 'react';
import type { VariantProps } from 'class-variance-authority';
import type { buttonVariants } from './variants';

export type ButtonHoverAnimation = 'none' | 'lift' | 'scale' | 'fade';

export type ButtonIconPlacement = 'start' | 'end';

export type ButtonIconComponent = ComponentType<
  Omit<SVGProps<SVGSVGElement>, 'ref'>
>;

type BaseButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'color'> &
  Omit<VariantProps<typeof buttonVariants>, 'compact'> & {
    icon?: ButtonIconComponent;
    iconPlacement?: ButtonIconPlacement;
    hoverAnimation?: ButtonHoverAnimation;
    loading?: boolean;
    loadingIndicator?: ReactNode;
    badge?: ReactNode;
    badgeClassName?: string;
    className?: string;
  };

type IconOnlyButtonProps = BaseButtonProps & {
  children?: never;
  icon: ButtonIconComponent;
  'aria-label': string;
};

type LabeledButtonProps = BaseButtonProps & {
  children: ReactNode;
  'aria-label'?: string;
};

export type ButtonProps = IconOnlyButtonProps | LabeledButtonProps;
