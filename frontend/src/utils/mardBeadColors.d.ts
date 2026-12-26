import type { CSSProperties } from 'react';

export interface MardSeriesInfo {
  id: string;
  key: string;
  name: string;
  label: string;
  shortLabel: string;
  group: 'standard' | 'special' | string;
  badge?: string;
  description?: string;
}

export interface BeadColorEntry {
  code: string;
  series: string;
  hex: string;
  name?: string;
  effect?: string;
  subHex?: string;
  gradient?: string | null;
  is_available?: boolean;
}

export const MARD_SERIES_INFO: MardSeriesInfo[];
export const DEFAULT_MARD_COLORS: BeadColorEntry[];

export function getMergedBeadColors(customBeadColorsJson?: unknown): BeadColorEntry[];
export function getContrastTextColor(hex?: string | null): string;
export function getBeadSwatchStyle(colorObj?: Partial<BeadColorEntry> | null): CSSProperties;
export function calculateSingleGroupTierTotal(product: unknown, qty: number): number;
export function calculateBeadsSubtotalWithMode(
  product: unknown,
  totalQty: number,
  colorBreakdown?: Record<string, number>
): number;
