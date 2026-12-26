import type { ComponentType, ElementType, MouseEventHandler, ReactNode } from 'react';

export interface ButtonProps {
  children?: ReactNode;
  variant?: 'primary' | 'secondary' | 'line' | 'ghost' | 'danger' | 'text' | string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | string;
  disabled?: boolean;
  softDisabled?: boolean;
  loading?: boolean;
  icon?: ReactNode;
  className?: string;
  type?: 'button' | 'submit' | 'reset';
  onClick?: MouseEventHandler<HTMLElement>;
  href?: string;
  target?: string;
  rel?: string;
  as?: ElementType;
  'data-testid'?: string;
  title?: string;
  'aria-label'?: string;
}

declare const Button: ComponentType<ButtonProps>;
export default Button;
