import type { ComponentType, CSSProperties } from 'react';

export interface BeadProps {
  size?: number;
  bw?: number;
  color?: string;
  empty?: boolean;
  className?: string;
  style?: CSSProperties & Record<string, string | number | undefined>;
}

export interface BeadMeterProps {
  count?: number;
  state?: 'ok' | 'low' | 'full' | 'past';
  isSelected?: boolean;
  className?: string;
}

export interface BeadLoaderProps {
  size?: 'sm' | 'md';
  className?: string;
}

export declare const Bead: ComponentType<BeadProps>;
export declare const BeadMeter: ComponentType<BeadMeterProps>;
export declare const BeadLoader: ComponentType<BeadLoaderProps>;
