import type { ComponentType, ElementType, MouseEventHandler, ReactNode } from 'react';

export interface CardProps {
  children?: ReactNode;
  gap?: number;
  muted?: boolean | string;
  className?: string;
  as?: ElementType;
  onClick?: MouseEventHandler<HTMLElement>;
  'data-testid'?: string;
}

export interface KVProps {
  label: ReactNode;
  value?: ReactNode;
  children?: ReactNode;
  tone?: 'save' | string;
  className?: string;
  leftClassName?: string;
  rightClassName?: string;
}

export interface DividerProps {
  className?: string;
}

export declare const Card: ComponentType<CardProps>;
export declare const KV: ComponentType<KVProps>;
export declare const Divider: ComponentType<DividerProps>;
export default Card;
